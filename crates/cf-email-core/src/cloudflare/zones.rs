use serde::Deserialize;

use crate::cloudflare::CloudflareClient;
use crate::cloudflare::types::{
    AccountDiscovery, RoutingAddressRule, SendingSubdomain, ZoneEmailOverview, ZoneInfo,
};
use crate::error::Result;

#[derive(Debug, Deserialize)]
struct RawZone {
    id: String,
    name: String,

    #[serde(default)]
    status: String,

    account: RawZoneAccount,
}

#[derive(Debug, Deserialize)]
struct RawZoneAccount {
    id: String,

    #[serde(default)]
    name: String,
}

#[derive(Debug, Deserialize)]
struct RawAccount {
    id: String,

    #[serde(default)]
    name: String,
}

#[derive(Debug, Deserialize)]
struct RawRoutingRule {
    #[serde(default)]
    id: Option<String>,

    #[serde(default)]
    tag: Option<String>,

    #[serde(default)]
    enabled: Option<bool>,

    #[serde(default)]
    matchers: Vec<RawMatcher>,

    #[serde(default)]
    actions: Vec<RawAction>,
}

#[derive(Debug, Deserialize)]
struct RawMatcher {
    #[serde(rename = "type")]
    matcher_type: String,

    #[serde(default)]
    field: Option<String>,

    #[serde(default)]
    value: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawAction {
    #[serde(rename = "type")]
    action_type: String,

    #[serde(default)]
    value: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct RawCatchAllRule {
    #[serde(default)]
    enabled: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct RawSendingSubdomain {
    tag: String,
    name: String,
    enabled: bool,

    #[serde(default)]
    return_path_domain: Option<String>,

    #[serde(default)]
    dkim_selector: Option<String>,
}

impl CloudflareClient {
    pub async fn list_zones(&self) -> Result<Vec<ZoneInfo>> {
        let mut zones = Vec::new();
        let mut page = 1u32;

        loop {
            let url = self.url(&format!("/zones?page={page}&per_page=50"));
            let response = self.http().get(url).send().await?;
            let (raw_zones, info) = Self::parse_envelope::<Vec<RawZone>>(response).await?;

            for raw in raw_zones {
                zones.push(ZoneInfo {
                    id: raw.id,
                    name: raw.name,
                    status: raw.status,
                    account_id: raw.account.id,
                    account_name: raw.account.name,
                });
            }

            let total_pages = info.map(|i| i.total_pages).unwrap_or(1);

            if page >= total_pages || total_pages == 0 {
                break;
            }

            page += 1;
        }

        zones.sort_by(|a, b| a.name.cmp(&b.name));

        Ok(zones)
    }

    pub async fn list_routing_rules(&self, zone_id: &str) -> Result<Vec<RoutingAddressRule>> {
        let mut rules = Vec::new();
        let mut page = 1u32;

        loop {
            let url = self.url(&format!(
                "/zones/{zone_id}/email/routing/rules?page={page}&per_page=50"
            ));
            let response = self.http().get(url).send().await?;
            let (raw_rules, info) = Self::parse_envelope::<Vec<RawRoutingRule>>(response).await?;

            for raw in raw_rules {
                let literal_to = raw.matchers.iter().find_map(|m| {
                    if m.matcher_type == "literal" && m.field.as_deref() == Some("to") {
                        m.value.clone()
                    } else {
                        None
                    }
                });

                let Some(address) = literal_to else {
                    continue;
                };

                let action_type = raw
                    .actions
                    .first()
                    .map(|a| a.action_type.clone())
                    .unwrap_or_else(|| "unknown".to_string());

                let destinations = raw
                    .actions
                    .into_iter()
                    .flat_map(|a| a.value)
                    .collect::<Vec<_>>();

                rules.push(RoutingAddressRule {
                    id: raw.id.or(raw.tag).unwrap_or_else(|| address.clone()),
                    address,
                    enabled: raw.enabled.unwrap_or(true),
                    destinations,
                    action_type,
                });
            }

            let total_pages = info.map(|i| i.total_pages).unwrap_or(1);

            if page >= total_pages || total_pages == 0 {
                break;
            }

            page += 1;
        }

        rules.sort_by(|a, b| a.address.cmp(&b.address));

        Ok(rules)
    }

    pub async fn get_catch_all_enabled(&self, zone_id: &str) -> Result<bool> {
        let url = self.url(&format!("/zones/{zone_id}/email/routing/rules/catch_all"));
        let response = self.http().get(url).send().await?;
        let (rule, _) = Self::parse_envelope::<RawCatchAllRule>(response).await?;

        Ok(rule.enabled.unwrap_or(false))
    }

    pub async fn list_sending_subdomains(&self, zone_id: &str) -> Result<Vec<SendingSubdomain>> {
        let url = self.url(&format!("/zones/{zone_id}/email/sending/subdomains"));
        let response = self.http().get(url).send().await?;
        let (raw_items, _) = Self::parse_envelope::<Vec<RawSendingSubdomain>>(response).await?;

        let mut subdomains = raw_items
            .into_iter()
            .map(|item| SendingSubdomain {
                tag: item.tag,
                name: item.name,
                enabled: item.enabled,
                return_path_domain: item.return_path_domain,
                dkim_selector: item.dkim_selector,
            })
            .collect::<Vec<_>>();

        subdomains.sort_by(|a, b| a.name.cmp(&b.name));

        Ok(subdomains)
    }

    async fn list_accounts_fallback(&self) -> Result<Vec<RawAccount>> {
        let url = self.url("/accounts?per_page=20");
        let response = self.http().get(url).send().await?;
        let (accounts, _) = Self::parse_envelope::<Vec<RawAccount>>(response).await?;

        Ok(accounts)
    }

    pub async fn discover_account(&self) -> Result<AccountDiscovery> {
        let mut warnings = Vec::new();

        let zones = match self.list_zones().await {
            Ok(zones) => zones,
            Err(err) => {
                warnings.push(format!("Unable to list zones (Zone:Read): {err}"));
                Vec::new()
            }
        };

        let (mut account_id, mut account_name) = zones
            .first()
            .map(|z| (Some(z.account_id.clone()), Some(z.account_name.clone())))
            .unwrap_or((None, None));

        if account_id.is_none() {
            match self.list_accounts_fallback().await {
                Ok(accounts) => {
                    if let Some(first) = accounts.first() {
                        account_id = Some(first.id.clone());
                        account_name = Some(first.name.clone());
                    }
                }
                Err(err) => {
                    warnings.push(format!(
                        "Unable to auto-discover Account ID (enter it manually in Settings if needed): {err}"
                    ));
                }
            }
        }

        let mut handles = tokio::task::JoinSet::new();

        for zone in zones {
            let client = self.clone();

            handles.spawn(async move {
                let mut zone_warnings = Vec::new();

                let (rules_res, catch_all_res, sending_res) = tokio::join!(
                    client.list_routing_rules(&zone.id),
                    client.get_catch_all_enabled(&zone.id),
                    client.list_sending_subdomains(&zone.id),
                );

                let routing_addresses = match rules_res {
                    Ok(rules) => rules,
                    Err(err) => {
                        zone_warnings.push(format!("Email Routing Rules: {err}"));
                        Vec::new()
                    }
                };

                let catch_all_enabled = catch_all_res.ok();

                let sending_subdomains = match sending_res {
                    Ok(subdomains) => subdomains,
                    Err(err) => {
                        zone_warnings.push(format!("Email Sending domains: {err}"));
                        Vec::new()
                    }
                };

                ZoneEmailOverview {
                    zone,
                    routing_addresses,
                    catch_all_enabled,
                    sending_subdomains,
                    warnings: zone_warnings,
                }
            });
        }

        let mut overviews = Vec::new();

        while let Some(joined) = handles.join_next().await {
            if let Ok(overview) = joined {
                overviews.push(overview);
            }
        }

        overviews.sort_by(|a, b| a.zone.name.cmp(&b.zone.name));

        Ok(AccountDiscovery {
            account_id,
            account_name,
            zones: overviews,
            warnings,
        })
    }
}
