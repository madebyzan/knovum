use serde::{Deserialize, Serialize};

#[derive(
    Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, schemars::JsonSchema, ts_rs::TS,
)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "snake_case")]
pub enum MediaBillingUnit {
    PerRequest,
    PerSecond,
}

/// Public retail pricing tier for managed Knovum Cloud media models.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct MediaPricingTier {
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolution: Option<String>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quality: Option<String>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration_seconds: Option<u16>,
    #[ts(optional)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio: Option<bool>,
    pub billing_unit: MediaBillingUnit,
    pub credit_cost: u32,
}

/// Public Knovum Cloud retail credit pricing attached exclusively to managed (`knovum_cloud`) models.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ts_rs::TS)]
#[ts(export_to = "ai/")]
#[serde(rename_all = "camelCase")]
pub struct ModelCreditPricing {
    #[serde(default, rename = "creditCostInputPer1M")]
    pub credit_cost_input_per_1m: u32,
    #[serde(default, rename = "creditCostOutputPer1M")]
    pub credit_cost_output_per_1m: u32,
    #[serde(default)]
    pub credit_cost_per_request: u32,
    #[serde(default)]
    pub pricing_tiers: Vec<MediaPricingTier>,
}

impl ModelCreditPricing {
    pub fn has_rates(&self) -> bool {
        self.credit_cost_input_per_1m > 0
            || self.credit_cost_output_per_1m > 0
            || self.credit_cost_per_request > 0
            || !self.pricing_tiers.is_empty()
    }
}
