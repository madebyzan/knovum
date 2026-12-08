use super::registry::ProviderEndpointPreset;

pub(super) const NO_PRESETS: &[ProviderEndpointPreset] = &[];

const fn preset(
    id: &'static str,
    label: &'static str,
    base_url: &'static str,
) -> ProviderEndpointPreset {
    ProviderEndpointPreset {
        id,
        label,
        base_url,
    }
}

pub(super) const DASHSCOPE_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://dashscope.aliyuncs.com/compatible-mode/v1/",
    ),
    preset(
        "international",
        "International (Singapore)",
        "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/",
    ),
    preset(
        "coding-plan",
        "Coding Plan (China)",
        "https://coding.dashscope.aliyuncs.com/v1/",
    ),
    preset(
        "coding-plan-intl",
        "Coding Plan (International)",
        "https://coding-intl.dashscope.aliyuncs.com/v1/",
    ),
];

pub(super) const QIANWENAI_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "pay-as-you-go",
        "Pay-as-you-go",
        "https://maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
    preset(
        "token-plan",
        "Token Plan",
        "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
    preset(
        "cn-beijing",
        "China (Beijing)",
        "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1/",
    ),
];

pub(super) const BAIDU_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "pay-as-you-go",
        "Pay-as-you-go",
        "https://qianfan.baidubce.com/v2/",
    ),
    preset(
        "coding-plan",
        "Coding Plan",
        "https://qianfan.baidubce.com/v2/coding/",
    ),
    preset(
        "token-plan",
        "Token Plan",
        "https://qianfan.baidubce.com/v2/tokenplan/personal/",
    ),
];

pub(super) const DOUBAO_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://ark.cn-beijing.volces.com/api/v3/",
    ),
    preset(
        "coding-plan",
        "Coding Plan",
        "https://ark.cn-beijing.volces.com/api/coding/v3/",
    ),
    preset(
        "byteplus",
        "International (BytePlus)",
        "https://ark.ap-southeast.bytepluses.com/api/v3/",
    ),
];

pub(super) const HUNYUAN_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "TokenHub · China",
        "https://tokenhub.tencentmaas.com/v1/",
    ),
    preset(
        "international",
        "TokenHub · International",
        "https://tokenhub-intl.tencentcloudmaas.com/v1/",
    ),
    preset(
        "us",
        "TokenHub · US",
        "https://tokenhub-us.tencentcloudmaas.com/v1/",
    ),
    preset(
        "token-plan-cn",
        "Token Plan · China",
        "https://api.lkeap.cloud.tencent.com/plan/v3/",
    ),
    preset(
        "token-plan-intl",
        "Token Plan · International",
        "https://tokenhub-intl.tencentcloudmaas.com/plan/v3/",
    ),
];

pub(super) const MOONSHOT_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.moonshot.cn/v1/"),
    preset(
        "international",
        "International",
        "https://api.moonshot.ai/v1/",
    ),
    preset(
        "kimi-code-cn",
        "Kimi Code · China",
        "https://api.kimi.com/coding/v1/",
    ),
    preset(
        "kimi-code-intl",
        "Kimi Code · International",
        "https://api.kimi.ai/coding/v1/",
    ),
];

pub(super) const ZHIPU_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (BigModel)",
        "https://open.bigmodel.cn/api/paas/v4/",
    ),
    preset(
        "coding-plan-cn",
        "Coding Plan · China",
        "https://open.bigmodel.cn/api/coding/paas/v4/",
    ),
    preset(
        "international",
        "International (Z.AI)",
        "https://api.z.ai/api/paas/v4/",
    ),
    preset(
        "coding-plan-intl",
        "Coding Plan · International",
        "https://api.z.ai/api/coding/paas/v4/",
    ),
];

pub(super) const MINIMAX_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.minimax.cn/v1/"),
    preset(
        "china-minimaxi",
        "China (minimaxi.com)",
        "https://api.minimaxi.com/v1/",
    ),
    preset(
        "international",
        "International",
        "https://api.minimax.io/v1/",
    ),
];

pub(super) const SILICONFLOW_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.siliconflow.cn/v1/"),
    preset(
        "international",
        "International",
        "https://api.siliconflow.com/v1/",
    ),
];

pub(super) const STEPFUN_PRESETS: &[ProviderEndpointPreset] = &[
    preset("china", "China", "https://api.stepfun.com/v1/"),
    preset(
        "international",
        "International",
        "https://api.stepfun.ai/v1/",
    ),
    preset(
        "step-plan",
        "Step Plan",
        "https://api.stepfun.ai/step_plan/v1/",
    ),
];

pub(super) const KLING_PRESETS: &[ProviderEndpointPreset] = &[
    preset(
        "china",
        "China (Beijing)",
        "https://api-beijing.klingai.com/",
    ),
    preset(
        "international",
        "International (Singapore)",
        "https://api-singapore.klingai.com/",
    ),
];
