import { search } from "fast-fuzzy";

type EmojiCategory = "frequent" | "people" | "nature" | "objects" | "symbols";

export interface EmojiDescriptor {
  readonly emoji: string;
  readonly shortcode: string;
  readonly category: EmojiCategory;
  readonly keywords: readonly string[];
}

type EmojiTuple = readonly [
  emoji: string,
  shortcode: string,
  category: EmojiCategory,
  keywords: readonly string[],
];

const RAW_EMOJIS: readonly EmojiTuple[] = [
  ["✨", "sparkles", "frequent", ["sparkle", "magic", "shine", "闪亮", "亮点", "星星"]],
  ["🔥", "fire", "frequent", ["hot", "flame", "trending", "火", "热门", "火焰"]],
  ["💡", "bulb", "frequent", ["idea", "tip", "light", "灵感", "想法", "提示"]],
  ["🚀", "rocket", "frequent", ["launch", "ship", "fast", "火箭", "发布", "起飞"]],
  ["✅", "white_check_mark", "frequent", ["check", "done", "ok", "完成", "勾选", "通过"]],
  ["⚠️", "warning", "frequent", ["alert", "caution", "注意", "警告"]],
  ["📌", "pushpin", "frequent", ["pin", "note", "important", "置顶", "图钉", "重点"]],
  ["🎯", "dart", "frequent", ["target", "goal", "focus", "目标", "精准"]],
  ["📝", "memo", "frequent", ["note", "write", "doc", "笔记", "记录", "文档"]],
  ["👍", "thumbsup", "frequent", ["like", "good", "approve", "赞", "点赞", "同意"]],
  ["❤️", "heart", "frequent", ["love", "like", "红心", "喜欢", "爱"]],
  ["🎉", "tada", "frequent", ["party", "celebrate", "congrats", "庆祝", "撒花"]],
  ["😀", "grinning", "people", ["smile", "happy", "笑", "开心"]],
  ["😊", "blush", "people", ["smile", "warm", "微笑", "害羞"]],
  ["😂", "joy", "people", ["laugh", "lol", "笑哭", "大笑"]],
  ["🤔", "thinking", "people", ["think", "hmm", "思考", "想想"]],
  ["😎", "sunglasses", "people", ["cool", "酷", "墨镜"]],
  ["🥳", "partying_face", "people", ["party", "celebrate", "派对", "庆祝"]],
  ["😅", "sweat_smile", "people", ["awkward", "relief", "汗", "尴尬"]],
  ["😍", "heart_eyes", "people", ["love", "adore", "花痴", "喜欢"]],
  ["🙏", "pray", "people", ["thanks", "please", "谢谢", "拜托", "合十"]],
  ["👏", "clap", "people", ["applause", "bravo", "鼓掌", "厉害"]],
  ["👋", "wave", "people", ["hello", "hi", "bye", "挥手", "你好"]],
  ["💪", "muscle", "people", ["strong", "power", "加油", "力量"]],
  ["👀", "eyes", "people", ["look", "watch", "review", "看", "关注", "围观"]],
  ["🧠", "brain", "people", ["smart", "think", "ai", "大脑", "思考"]],
  ["🌟", "star2", "nature", ["star", "favorite", "星星", "收藏"]],
  ["☀️", "sunny", "nature", ["sun", "day", "bright", "太阳", "晴天"]],
  ["🌙", "crescent_moon", "nature", ["moon", "night", "月亮", "夜晚"]],
  ["🌈", "rainbow", "nature", ["color", "hope", "彩虹"]],
  ["🌱", "seedling", "nature", ["grow", "plant", "new", "发芽", "成长"]],
  ["🌿", "herb", "nature", ["leaf", "nature", "green", "叶子", "自然"]],
  ["🍀", "four_leaf_clover", "nature", ["luck", "lucky", "幸运", "四叶草"]],
  ["🌊", "ocean", "nature", ["wave", "water", "sea", "海浪", "海洋"]],
  ["⚡", "zap", "nature", ["lightning", "fast", "bolt", "闪电", "快速"]],
  ["❄️", "snowflake", "nature", ["cold", "winter", "ice", "雪花", "冬天"]],
  ["📚", "books", "objects", ["read", "study", "knowledge", "书", "阅读", "知识"]],
  ["📖", "open_book", "objects", ["read", "guide", "book", "打开的书", "指南"]],
  ["🔖", "bookmark", "objects", ["save", "tag", "书签", "标记"]],
  ["🏷️", "label", "objects", ["tag", "category", "标签", "分类"]],
  ["📎", "paperclip", "objects", ["attach", "file", "附件", "回形针"]],
  ["🔗", "link", "objects", ["url", "chain", "链接", "关联"]],
  ["📊", "bar_chart", "objects", ["chart", "data", "stats", "图表", "数据", "统计"]],
  ["📈", "chart_with_upwards_trend", "objects", ["growth", "up", "stock", "上涨", "增长", "趋势"]],
  ["📉", "chart_with_downwards_trend", "objects", ["down", "drop", "下跌", "下降"]],
  ["💻", "computer", "objects", ["code", "dev", "laptop", "电脑", "开发", "编程"]],
  ["🛠️", "hammer_and_wrench", "objects", ["tools", "build", "fix", "工具", "修复"]],
  ["⚙️", "gear", "objects", ["settings", "config", "设置", "配置"]],
  ["🔍", "mag", "objects", ["search", "find", "inspect", "搜索", "查找"]],
  ["🔒", "lock", "objects", ["security", "private", "锁", "安全", "私密"]],
  ["🔑", "key", "objects", ["access", "solution", "钥匙", "关键"]],
  ["📅", "date", "objects", ["calendar", "schedule", "日历", "日期", "计划"]],
  ["⏱️", "stopwatch", "objects", ["time", "timer", "speed", "计时", "速度"]],
  ["🧭", "compass", "objects", ["direction", "explore", "指南针", "方向"]],
  ["🎨", "art", "objects", ["design", "paint", "style", "设计", "画板", "艺术"]],
  ["☕", "coffee", "objects", ["drink", "break", "cafe", "咖啡", "休息"]],
  ["🏆", "trophy", "objects", ["win", "award", "best", "奖杯", "冠军"]],
  ["❌", "x", "symbols", ["no", "wrong", "close", "错误", "取消", "叉"]],
  ["❗", "exclamation", "symbols", ["important", "alert", "感叹号", "重要"]],
  ["❓", "question", "symbols", ["help", "ask", "问号", "疑问"]],
  ["💬", "speech_balloon", "symbols", ["comment", "chat", "talk", "评论", "对话"]],
  ["💭", "thought_balloon", "symbols", ["think", "idea", "想法", "思考"]],
  ["🔔", "bell", "symbols", ["notify", "reminder", "提醒", "铃铛"]],
  ["🚩", "triangular_flag_on_post", "symbols", ["flag", "milestone", "旗帜", "里程碑"]],
  ["🟢", "green_circle", "symbols", ["green", "ok", "online", "绿灯", "正常"]],
  ["🟡", "yellow_circle", "symbols", ["yellow", "pending", "黄灯", "待定"]],
  ["🔴", "red_circle", "symbols", ["red", "blocked", "urgent", "红灯", "紧急"]],
  ["🔵", "blue_circle", "symbols", ["blue", "info", "蓝点", "信息"]],
  ["🟣", "purple_circle", "symbols", ["purple", "violet", "紫点"]],
  ["➡️", "arrow_right", "symbols", ["next", "right", "arrow", "右箭头", "下一步"]],
  ["⬆️", "arrow_up", "symbols", ["up", "top", "上箭头"]],
  ["⬇️", "arrow_down", "symbols", ["down", "bottom", "下箭头"]],
  ["🔄", "arrows_counterclockwise", "symbols", ["sync", "refresh", "loop", "同步", "刷新"]],
  ["➕", "heavy_plus_sign", "symbols", ["add", "plus", "new", "加号", "新增"]],
  ["✨", "magic", "symbols", ["ai", "generate", "魔法", "生成"]],
];

const EMOJI_CATALOG: readonly EmojiDescriptor[] = RAW_EMOJIS.filter(
  (entry, index, list) => list.findIndex((other) => other[1] === entry[1]) === index,
).map(([emoji, shortcode, category, keywords]) => ({
  emoji,
  shortcode,
  category,
  keywords,
}));

export function filterEmojiCatalog(query: string, limit = 36): readonly EmojiDescriptor[] {
  const normalized = query.trim();
  if (!normalized) return EMOJI_CATALOG.slice(0, limit);
  return search(normalized, [...EMOJI_CATALOG], {
    keySelector: (item) => [item.shortcode, ...item.keywords, item.emoji],
    threshold: 0.55,
  }).slice(0, limit);
}
