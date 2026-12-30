use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudAccountUser {
    pub id: String,
    pub email: String,
    pub name: String,
    pub image: Option<String>,
    pub role: String,
    pub email_verified: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudCreditWallet {
    pub monthly_remaining_credits: i64,
    pub bonus_remaining_credits: i64,
    pub topup_remaining_credits: i64,
    pub total_available_credits: i64,
    pub held_credits: i64,
    pub monthly_reset_at: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudEntitlements {
    pub tier: String,
    #[serde(default)]
    pub tier_label: String,
    pub status: String,
    pub cloud_sync_enabled: bool,
    pub managed_gateway_enabled: bool,
    pub monthly_ai_credits: i64,
    pub max_team_seats: i64,
    pub current_period_ends_at: Option<String>,
    pub wallet: CloudCreditWallet,
}

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudDesktopDevice {
    pub id: String,
    pub device_name: String,
    pub platform: String,
    pub app_version: String,
    pub last_seen_at: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase", default)]
pub struct CloudFeatureFlags {
    pub subscriptions_enabled: bool,
    pub managed_ai_enabled: bool,
    pub redemptions_enabled: bool,
    pub referrals_enabled: bool,
    pub cloud_backup_enabled: bool,
    pub signups_enabled: bool,
    pub maintenance_mode: bool,
}

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudAccountSnapshot {
    pub signed_in: bool,
    pub current_device_id: Option<String>,
    pub web_account_url: String,
    pub web_support_url: String,
    pub user: Option<CloudAccountUser>,
    pub entitlements: Option<CloudEntitlements>,
    pub devices: Vec<CloudDesktopDevice>,
    pub flags: CloudFeatureFlags,
}

#[derive(Clone, Debug, Serialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudBrowserAuthStart {
    pub authorization_url: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "settings/")]
#[serde(rename_all = "camelCase")]
pub struct CloudCampaign {
    pub id: String,
    pub name: String,
    pub priority: i32,
    pub surface: String,
    pub placement: String,
    pub tone: String,
    pub modal_layout: String,
    pub badge: Option<String>,
    pub title: String,
    pub description: String,
    #[serde(default)]
    pub highlights: Vec<String>,
    pub image_url: Option<String>,
    pub cta_label: Option<String>,
    pub cta_url: Option<String>,
    pub tier_target: String,
    pub frequency: String,
}
