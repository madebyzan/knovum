// Generated from Rust contracts. Do not edit.
export const usagePurposes = ["builtin_agent","editor","knowledge","knowledge_indexing","translation","visual_analysis"] as const;
export const providerKinds = ["openai","openai-compatible","openrouter","anthropic","gemini","qwen","qianwenai","deepseek","zhipu","siliconflow","kling","grok","groq","mistral","together","stepfun","moonshot","doubao","minimax","ollama","perplexity","cohere","baidu","hunyuan","baichuan","sensenova","spark","cerebras","fireworks","lmstudio"] as const;
export const executionCapabilities = ["text-generation","vision-understanding","image-generation","video-generation","embedding"] as const;
export const imageInputModes = ["text-to-image","image-to-image","multi-reference"] as const;
export const videoInputModes = ["text-to-video","image-to-video","first-last-frame","reference-images"] as const;
export const chatModelProtocols = ["open_ai_chat","open_ai_responses","anthropic","gemini","ollama","deep_seek","groq"] as const;
export const externalAgentKinds = ["codex","claude_code","gemini_cli","github_copilot","open_code","qwen_code","qoder_cli","qoder_cn","kimi_cli","auggie_cli","cline","cursor","antigravity","grok_build","goose","open_interpreter","trae","openhands","junie","mistral_vibe","codebuddy","minimax_code","pi_acp","hermes","openclaw","devin","glm_agent","amp","factory_droid","poolside","bob"] as const;
export const preferenceThemes = ["system","light","dark"] as const;
export const preferenceDensities = ["compact","comfortable"] as const;
export const preferenceTextSizes = ["small","default","large"] as const;
export const preferenceLocales = ["system","en","zh-CN","zh-TW","ja","ko","fr","de","es","pt-BR","it","ru"] as const;
export const canvasBackgroundPatterns = ["dots","grid","none"] as const;
export const routingCapabilities = {"writing":"text-generation","knowledge":"text-generation","visual-understanding":"vision-understanding","translation":"text-generation","image-generation":"image-generation","video-generation":"video-generation"} as const;
export const preferencesSchemaVersion = 1 as const;
export const workbenchWidthLimits = {"sidebar":[200,320],"rightSidebar":[300,480]} as const;
export const preferenceDefaults = {"theme":"system","density":"compact","textSize":"default","locale":"system","backgroundTaskNotifications":true,"restorePreviousWorkspace":true,"workbench":{"sidebarVisible":true,"sidebarWidth":224,"rightSidebarVisible":false,"rightSidebarWidth":380},"canvas":{"backgroundPattern":"dots"}} as const;
