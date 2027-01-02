use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Hash, Serialize, JsonSchema, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export_to = "spaces/")]
pub enum SocialPlatformId {
    WechatOfficial,
    Xiaohongshu,
    Zhihu,
    Juejin,
    Csdn,
    Bilibili,
    Douyin,
    WechatChannels,
    X,
    Linkedin,
    Reddit,
    Youtube,
    Instagram,
}

impl SocialPlatformId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::WechatOfficial => "wechat_official",
            Self::Xiaohongshu => "xiaohongshu",
            Self::Zhihu => "zhihu",
            Self::Juejin => "juejin",
            Self::Csdn => "csdn",
            Self::Bilibili => "bilibili",
            Self::Douyin => "douyin",
            Self::WechatChannels => "wechat_channels",
            Self::X => "x",
            Self::Linkedin => "linkedin",
            Self::Reddit => "reddit",
            Self::Youtube => "youtube",
            Self::Instagram => "instagram",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw {
            "wechat_official" => Ok(Self::WechatOfficial),
            "xiaohongshu" => Ok(Self::Xiaohongshu),
            "zhihu" => Ok(Self::Zhihu),
            "juejin" => Ok(Self::Juejin),
            "csdn" => Ok(Self::Csdn),
            "bilibili" => Ok(Self::Bilibili),
            "douyin" => Ok(Self::Douyin),
            "wechat_channels" => Ok(Self::WechatChannels),
            "x" => Ok(Self::X),
            "linkedin" => Ok(Self::Linkedin),
            "reddit" => Ok(Self::Reddit),
            "youtube" => Ok(Self::Youtube),
            "instagram" => Ok(Self::Instagram),
            _ => Err(format!("Unsupported social platform: {raw}")),
        }
    }

    pub const fn supports_external_url(self) -> bool {
        !matches!(self, Self::WechatChannels)
    }

    pub fn compose_url(self, subreddit: Option<&str>, has_video: bool) -> String {
        match self {
            Self::WechatOfficial => "https://mp.weixin.qq.com/".to_owned(),
            Self::Xiaohongshu => {
                if has_video {
                    "https://creator.xiaohongshu.com/publish/publish?source=official&target=video"
                        .to_owned()
                } else {
                    "https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image"
                        .to_owned()
                }
            }
            Self::Zhihu => "https://zhuanlan.zhihu.com/write".to_owned(),
            Self::Juejin => "https://juejin.cn/editor/drafts/new?v=2".to_owned(),
            Self::Csdn => "https://editor.csdn.net/md/".to_owned(),
            Self::Bilibili => "https://member.bilibili.com/platform/upload/video/frame".to_owned(),
            Self::Douyin => "https://creator.douyin.com/creator-micro/content/upload".to_owned(),
            Self::WechatChannels => {
                "https://channels.weixin.qq.com/platform/post/create".to_owned()
            }
            Self::X => "https://x.com/compose/post".to_owned(),
            Self::Linkedin => "https://www.linkedin.com/feed/?shareActive=true".to_owned(),
            Self::Reddit => match subreddit
                .map(str::trim)
                .map(|s| s.trim_start_matches("r/").trim())
                .filter(|s| !s.is_empty() && !matches!(*s, "." | ".."))
            {
                Some(sub) => {
                    let mut url = url::Url::parse("https://www.reddit.com/")
                        .expect("static reddit base URL is valid");
                    if let Ok(mut segments) = url.path_segments_mut() {
                        segments.clear().extend(["r", sub, "submit"]);
                    }
                    url.into()
                }
                None => "https://www.reddit.com/submit".to_owned(),
            },
            Self::Youtube => "https://www.youtube.com/upload".to_owned(),
            Self::Instagram => "https://www.instagram.com/".to_owned(),
        }
    }
}
