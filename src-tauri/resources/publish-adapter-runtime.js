var KnovumPublishRuntime = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// browser-extensions/knovum-publish/src/adapters/dom-primitives.ts
	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
	function buildAdapterOutcome(filledFields, missingFields, displayName) {
		if (filledFields.length === 0) return {
			status: "fallback_copied",
			filledFields,
			missingFields,
			stepMessage: `${displayName}: editor fields were not detected; formatted content copied to clipboard.`
		};
		return {
			status: "ready_to_publish",
			filledFields,
			missingFields,
			stepMessage: `${displayName}: ${missingFields.length > 0 ? `filled ${filledFields.join(", ")}. Review remaining fields and click Publish.` : "ready — review the formatted post and click Publish."}`
		};
	}
	function collectShadowMatches(root, selector, acc) {
		try {
			const direct = root.querySelectorAll(selector);
			for (let i = 0; i < direct.length; i += 1) acc.push(direct[i]);
		} catch {
			return;
		}
		const elements = root.querySelectorAll("*");
		for (let i = 0; i < elements.length; i += 1) {
			const shadow = elements[i].shadowRoot;
			if (shadow) collectShadowMatches(shadow, selector, acc);
		}
	}
	function isHiddenInline(el) {
		if (!(el instanceof HTMLElement)) return false;
		if (el instanceof HTMLInputElement && el.type === "file") return false;
		if (el.style.display === "none" || el.style.visibility === "hidden") return true;
		return el.getAttribute("aria-hidden") === "true";
	}
	function hasVisibleRect(el) {
		if (isHiddenInline(el)) return false;
		const rect = el.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0;
	}
	function queryAllShadow(root, selector) {
		const matches = [];
		collectShadowMatches(root, selector, matches);
		return matches;
	}
	function pickPreferredMatch(matches, fallback) {
		let candidate = fallback;
		for (let i = 0; i < matches.length; i += 1) {
			const el = matches[i];
			if (hasVisibleRect(el)) return {
				visible: el,
				candidate
			};
			if (!candidate && !isHiddenInline(el)) candidate = el;
		}
		return {
			visible: null,
			candidate
		};
	}
	function queryFirst(doc, selectors) {
		let candidate = null;
		for (const selector of selectors) {
			try {
				const light = pickPreferredMatch(doc.querySelectorAll(selector), candidate);
				if (light.visible) return light.visible;
				candidate = light.candidate;
				if (candidate) continue;
			} catch {
				continue;
			}
			const shadow = pickPreferredMatch(queryAllShadow(doc, selector), candidate);
			if (shadow.visible) return shadow.visible;
			candidate = shadow.candidate;
		}
		return candidate;
	}
	async function waitForAnySelector(doc, selectors, timeoutMs = 15e3) {
		const immediate = queryFirst(doc, selectors);
		if (immediate) return immediate;
		return new Promise((resolve) => {
			let settled = false;
			let scheduled = false;
			const finish = (el) => {
				if (settled) return;
				settled = true;
				observer.disconnect();
				clearInterval(poller);
				clearTimeout(timer);
				resolve(el);
			};
			const probe = () => {
				if (settled) return;
				const found = queryFirst(doc, selectors);
				if (found) finish(found);
			};
			const scheduleProbe = () => {
				if (settled || scheduled) return;
				scheduled = true;
				setTimeout(() => {
					scheduled = false;
					probe();
				}, 160);
			};
			const observer = new MutationObserver(scheduleProbe);
			const root = doc.body ?? doc.documentElement;
			if (root) observer.observe(root, {
				childList: true,
				subtree: true
			});
			const poller = setInterval(probe, 250);
			const timer = setTimeout(() => finish(queryFirst(doc, selectors)), timeoutMs);
		});
	}
	function unwrapSectionContainer(html) {
		return html.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
	}
	function setControlledInputValue(el, value) {
		el.click();
		el.focus();
		const proto = el.tagName === "TEXTAREA" ? globalThis.HTMLTextAreaElement.prototype : globalThis.HTMLInputElement.prototype;
		const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
		if (descriptor?.set) descriptor.set.call(el, value);
		else el.value = value;
		el.dispatchEvent(new Event("input", {
			bubbles: true,
			composed: true,
			cancelable: true
		}));
		el.dispatchEvent(new Event("change", {
			bubbles: true,
			composed: true,
			cancelable: true
		}));
		return true;
	}
	function findButtonByTextOrder(doc, buttonTexts) {
		const allBtns = [...(doc.querySelector("[role='dialog']") ?? doc).querySelectorAll("button")];
		for (const target of buttonTexts) {
			const match = allBtns.find((btn) => (btn.textContent ?? "").replace(/\s+/gu, " ").trim() === target && !isHiddenInline(btn));
			if (match) return match;
		}
		return null;
	}
	function highlightButtonBySelectorOrText(doc, selectors, buttonTexts = []) {
		const button = queryFirst(doc, selectors) ?? findButtonByTextOrder(doc, buttonTexts);
		if (!button) return;
		button.scrollIntoView({
			behavior: "smooth",
			block: "center"
		});
		button.style.outline = "2px solid #2563EB";
		button.style.outlineOffset = "3px";
	}
	function highlightPublishButton(doc, selectors) {
		highlightButtonBySelectorOrText(doc, selectors);
	}
	function recordFillResult(ok, name, filled, missing) {
		if (ok) filled.push(name);
		else missing.push(name);
	}
	async function fillControlledTitleField(options) {
		if (!options.title) return;
		const el = await waitForAnySelector(options.doc, options.selectors);
		const value = options.maxLength ? options.title.slice(0, options.maxLength) : options.title;
		recordFillResult(Boolean(el && setControlledInputValue(el, value)), "title", options.filled, options.missing);
	}
	async function copyFallbackToClipboard(html, plainText) {
		try {
			if (navigator.clipboard && typeof ClipboardItem !== "undefined" && html) {
				const item = new ClipboardItem({
					"text/html": new Blob([html], { type: "text/html" }),
					"text/plain": new Blob([plainText], { type: "text/plain" })
				});
				await navigator.clipboard.write([item]);
				return true;
			}
			if (navigator.clipboard) {
				await navigator.clipboard.writeText(plainText);
				return true;
			}
		} catch {}
		return false;
	}
	// browser-extensions/knovum-publish/src/adapters/dom-media.ts
	function decodeAssetFiles(assets) {
		return assets.map((asset) => {
			const binary = atob(asset.base64);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
			return new File([bytes], asset.fileName, { type: asset.mimeType });
		});
	}
	function assetDataUri(asset) {
		return `data:${asset.mimeType};base64,${asset.base64}`;
	}
	function matchAssetByUrl(url, assets) {
		let decoded = url;
		try {
			decoded = decodeURIComponent(url);
		} catch {}
		const normalized = decoded.replace(/\\/gu, "/");
		return assets.find((asset) => normalized.endsWith(`/${asset.fileName}`) || normalized.endsWith(asset.fileName));
	}
	/**
	* Replaces local `asset://` / `asset.localhost` image sources inside `bodyHtml` with inline
	* base64 data URIs so external editors (WeChat, Zhihu, Medium) can render & upload them cleanly.
	*/
	function hydratePayloadInlineAssets(payload, assets) {
		const imageAssets = assets.filter((a) => a.mimeType.startsWith("image/") && a.base64);
		if (imageAssets.length === 0) return payload;
		const byId = new Map(imageAssets.map((a) => [a.assetId, a]));
		const bodyHtml = payload.bodyHtml.replace(/<img\b[^>]*>/giu, (tag) => {
			const idMatch = /data-knovum-asset-id="([^"]+)"/iu.exec(tag);
			const srcMatch = /src="([^"]+)"/iu.exec(tag);
			const matched = (idMatch?.[1] ? byId.get(idMatch[1]) : void 0) ?? (srcMatch?.[1] && /^(?:asset:|https?:\/\/asset\.localhost)/iu.test(srcMatch[1]) ? matchAssetByUrl(srcMatch[1], imageAssets) : void 0);
			if (!matched) return tag;
			const dataUrl = assetDataUri(matched);
			return srcMatch ? tag.replace(srcMatch[0], `src="${dataUrl}"`) : tag;
		});
		const bodyMarkdown = payload.bodyMarkdown.replace(/!\[([^\]]*)\]\(([^)]+)\)/gu, (full, alt, dest) => {
			if (!/^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu.test(dest.trim())) return full;
			const matched = matchAssetByUrl(dest.trim(), imageAssets);
			return `<!-- ${alt.trim() || matched?.fileName || "image"} -->`;
		});
		return {
			...payload,
			bodyHtml,
			bodyMarkdown
		};
	}
	function attachFilesToInput(input, assets) {
		if (assets.length === 0) return false;
		const dt = new DataTransfer();
		for (const file of decodeAssetFiles(assets)) dt.items.add(file);
		try {
			input.files = dt.files;
		} catch {
			Object.defineProperty(input, "files", {
				configurable: true,
				value: dt.files
			});
		}
		input.dispatchEvent(new Event("input", {
			bubbles: true,
			composed: true
		}));
		input.dispatchEvent(new Event("change", {
			bubbles: true,
			composed: true
		}));
		return true;
	}
	function pasteImageFilesIntoEditor(el, assets, maxCount = 9) {
		const images = assets.filter((a) => a.mimeType.startsWith("image/") && a.base64).slice(0, maxCount);
		if (images.length === 0) return false;
		try {
			const dt = new DataTransfer();
			for (const file of decodeAssetFiles(images)) dt.items.add(file);
			el.focus();
			el.dispatchEvent(new ClipboardEvent("paste", {
				bubbles: true,
				cancelable: true,
				composed: true,
				clipboardData: dt
			}));
			return true;
		} catch {
			return false;
		}
	}
	async function attachOptionalImages(options) {
		if (options.assets.length === 0) return false;
		const input = queryFirst(options.doc, options.selectors);
		if (!input) return false;
		await options.onUploading();
		attachFilesToInput(input, options.assets.slice(0, options.maxCount));
		options.filled.push(options.fieldName);
		return true;
	}
	async function resolveMediaInput(doc, selectors, triggerSelectors) {
		const existing = queryFirst(doc, selectors);
		if (existing || !triggerSelectors?.length) return existing;
		const trigger = queryFirst(doc, triggerSelectors);
		if (!trigger) return null;
		trigger.click();
		await sleep(500);
		return waitForAnySelector(doc, selectors, 6e3);
	}
	async function attachOptionalMedia(options) {
		const videos = options.assets.filter((a) => a.mimeType.startsWith("video/"));
		const images = options.assets.filter((a) => a.mimeType.startsWith("image/"));
		const isVideo = videos.length > 0;
		const chosen = isVideo ? [videos[0]] : images.slice(0, options.maxImages);
		if (chosen.length === 0) return false;
		const selectors = isVideo ? options.videoSelectors : options.imageSelectors;
		const input = await resolveMediaInput(options.doc, selectors, options.triggerSelectors);
		if (!input) return false;
		await options.onUploading(isVideo);
		attachFilesToInput(input, chosen);
		options.filled.push(isVideo ? "video" : "media");
		await sleep(isVideo ? 1200 : 400);
		return true;
	}
	// browser-extensions/knovum-publish/src/adapters/dom-editors.ts
	function selectAllContents(doc, el) {
		try {
			const selection = doc.getSelection();
			if (!selection) return;
			const range = doc.createRange();
			range.selectNodeContents(el);
			selection.removeAllRanges();
			selection.addRange(range);
		} catch {}
	}
	function verificationNeedle(plainText) {
		const compact = plainText.replace(/^#{1,6}\s+/gmu, "").replace(/[*_`>~]/gu, "").replace(/\s+/gu, " ").trim();
		return compact.slice(0, Math.min(12, compact.length));
	}
	function contentLanded(el, plainText, beforeText) {
		if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value.trim().length > 0;
		const current = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
		if (!current) return false;
		const needle = verificationNeedle(plainText);
		if (!needle) return current.length > 0;
		return current.includes(needle) || current !== beforeText && current.length >= Math.min(20, needle.length);
	}
	async function clearAndFocusEditor(doc, el) {
		const hadContent = (el.textContent ?? "").trim().length > 0;
		el.click();
		el.focus();
		selectAllContents(doc, el);
		try {
			el.dispatchEvent(new InputEvent("beforeinput", {
				bubbles: true,
				cancelable: true,
				composed: true,
				inputType: "deleteByCut"
			}));
		} catch {}
		if ((el.textContent ?? "").trim().length > 0 && typeof doc.execCommand === "function") try {
			selectAllContents(doc, el);
			doc.execCommand("selectAll", false);
			doc.execCommand("delete", false);
		} catch {}
		if (hadContent) await sleep(80);
	}
	function dispatchSyntheticPaste(el, html, plainText) {
		try {
			const dt = new DataTransfer();
			if (html) dt.setData("text/html", html);
			dt.setData("text/plain", plainText);
			el.dispatchEvent(new ClipboardEvent("paste", {
				bubbles: true,
				cancelable: true,
				composed: true,
				clipboardData: dt
			}));
		} catch {}
	}
	async function applyExecCommandInsert(doc, el, html, plainText) {
		try {
			await clearAndFocusEditor(doc, el);
			if (typeof doc.execCommand === "function") doc.execCommand(html ? "insertHTML" : "insertText", false, html || plainText);
		} catch {}
		el.dispatchEvent(new InputEvent("input", {
			bubbles: true,
			composed: true,
			inputType: "insertFromPaste"
		}));
	}
	function applyDirectFallback(el, html, plainText, beforeText) {
		try {
			el.focus();
			el.dispatchEvent(new InputEvent("beforeinput", {
				bubbles: true,
				cancelable: true,
				composed: true,
				inputType: "insertText",
				data: plainText
			}));
		} catch {}
		if (!contentLanded(el, plainText, beforeText)) {
			if (html) el.innerHTML = html;
			else el.textContent = plainText;
		}
		el.dispatchEvent(new InputEvent("input", {
			bubbles: true,
			composed: true,
			inputType: "insertText"
		}));
	}
	async function pasteRichContent(doc, el, html, plainText) {
		const beforeText = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
		await clearAndFocusEditor(doc, el);
		dispatchSyntheticPaste(el, html, plainText);
		await sleep(160);
		if (contentLanded(el, plainText, beforeText)) return true;
		await applyExecCommandInsert(doc, el, html, plainText);
		await sleep(140);
		if (contentLanded(el, plainText, beforeText)) return true;
		applyDirectFallback(el, html, plainText, beforeText);
		await sleep(80);
		return contentLanded(el, plainText, beforeText);
	}
	/** ProseMirror, TipTap, and Lexical editors update internal state & buttons cleanly via execCommand first. */
	async function execRichContent(doc, el, html, plainText) {
		const beforeText = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
		await applyExecCommandInsert(doc, el, html, plainText);
		await sleep(220);
		if (contentLanded(el, plainText, beforeText)) return true;
		return pasteRichContent(doc, el, html, plainText);
	}
	function trySetCodeMirror6(el, markdown) {
		const host = el.closest(".cm-editor") ?? el;
		const view = el.cmView?.view ?? host.cmView?.view;
		if (!view || typeof view.dispatch !== "function") return false;
		view.dispatch({ changes: {
			from: 0,
			to: view.state.doc.length,
			insert: markdown
		} });
		return true;
	}
	async function tryPasteCodeMirror5Textarea(doc, el, markdown) {
		if (!(el instanceof HTMLTextAreaElement) || !el.closest(".CodeMirror")) return false;
		el.focus();
		const isMac = doc.defaultView?.navigator?.platform?.includes("Mac") ?? false;
		el.dispatchEvent(new KeyboardEvent("keydown", {
			key: "a",
			code: "KeyA",
			keyCode: 65,
			which: 65,
			metaKey: isMac,
			ctrlKey: !isMac,
			bubbles: true,
			cancelable: true
		}));
		dispatchSyntheticPaste(el, "", markdown);
		await sleep(150);
		return true;
	}
	async function setMarkdownEditorValue(doc, el, markdown) {
		const cmInstance = el.CodeMirror;
		if (cmInstance && typeof cmInstance.setValue === "function") {
			cmInstance.setValue(markdown);
			return true;
		}
		if (trySetCodeMirror6(el, markdown)) return true;
		if (await tryPasteCodeMirror5Textarea(doc, el, markdown)) return true;
		if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return setControlledInputValue(el, markdown);
		return pasteRichContent(doc, el, "", markdown);
	}
	async function fillMarkdownBodyField(options) {
		const editorEl = await waitForAnySelector(options.doc, options.selectors);
		recordFillResult(editorEl ? await setMarkdownEditorValue(options.doc, editorEl, options.markdown) : false, "markdown", options.filled, options.missing);
		return editorEl;
	}
	// browser-extensions/knovum-publish/src/adapters/platforms/csdn.ts
	var csdnAdapter = {
		platformId: "csdn",
		displayName: "CSDN",
		loginUrlHints: ["passport.csdn.net"],
		loginSelectors: [".login-box", ".main-login"],
		publishButtonSelectors: ["button.btn-publish", ".article-bar__user-box button"],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			await report("filling_content", "Filling CSDN title and Markdown…");
			const titleDisplay = queryFirst(doc, [".article-bar__title-display", ".article-bar__input-box"]);
			if (titleDisplay) {
				titleDisplay.click();
				await sleep(120);
			}
			await fillControlledTitleField({
				doc,
				selectors: [
					".article-bar__title--input",
					".article-bar__title input",
					"input[placeholder*='文章标题']"
				],
				title: payload.title,
				filled,
				missing
			});
			const editorEl = await fillMarkdownBodyField({
				doc,
				selectors: [
					"pre.editor__inner[contenteditable='true']",
					".editor__inner[contenteditable='true']",
					".CodeMirror textarea",
					"pre.editor__inner",
					"[contenteditable='true']"
				],
				markdown: payload.bodyMarkdown,
				filled,
				missing
			});
			if (editorEl && pasteImageFilesIntoEditor(editorEl, assets, 6)) filled.push("images");
			highlightPublishButton(doc, this.publishButtonSelectors);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/juejin.ts
	var juejinAdapter = {
		platformId: "juejin",
		displayName: "Juejin",
		loginUrlHints: ["/login"],
		loginSelectors: [".auth-modal-box", ".login-dialog"],
		publishButtonSelectors: [
			"button.xitu-btn:not(.btn-drafts)",
			"button.publish-btn",
			".publish-popup button"
		],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			await report("filling_content", "Filling Juejin title and Markdown…");
			await fillControlledTitleField({
				doc,
				selectors: ["input.title-input", "input[placeholder*='输入文章标题']"],
				title: payload.title,
				filled,
				missing
			});
			const editorEl = await fillMarkdownBodyField({
				doc,
				selectors: [
					".bytemd-editor .CodeMirror textarea",
					".CodeMirror textarea",
					".bytemd-editor .cm-content",
					".CodeMirror",
					".bytemd-editor textarea"
				],
				markdown: payload.bodyMarkdown,
				filled,
				missing
			});
			if (editorEl && pasteImageFilesIntoEditor(editorEl, assets, 6)) filled.push("images");
			highlightPublishButton(doc, this.publishButtonSelectors);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/linkedin.ts
	var linkedinAdapter = {
		platformId: "linkedin",
		displayName: "LinkedIn",
		loginUrlHints: ["/login", "/uas/login"],
		loginSelectors: ["form.login__form", "#username"],
		publishButtonSelectors: ["button.share-actions__primary-action", "button[aria-label='Post']"],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			await report("filling_content", "Filling LinkedIn share composer…");
			const startBtn = queryFirst(doc, ["button.share-box-feed-entry__trigger", "button[aria-label*='Start a post']"]);
			if (startBtn && !queryFirst(doc, [".tiptap.ProseMirror[contenteditable='true']", ".ql-editor[contenteditable='true']"])) {
				startBtn.click();
				await sleep(700);
			}
			const editor = await waitForAnySelector(doc, [
				".tiptap.ProseMirror[contenteditable='true']",
				".share-creation-state__text-editor .ql-editor",
				".ql-editor[contenteditable='true']",
				"[role='textbox'][contenteditable='true']"
			], 16e3);
			const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
			const text = `${payload.plainText.trim()}${tagsLine}`.trim();
			recordFillResult(editor ? await execRichContent(doc, editor, "", text) : false, "body", filled, missing);
			await attachOptionalMedia({
				doc,
				assets,
				videoSelectors: ["input[type='file'][accept*='video']", "input[type='file']"],
				imageSelectors: ["input[type='file'][accept*='image']", "input[type='file']"],
				triggerSelectors: [
					"button[aria-label*='媒体']",
					"button[aria-label*='Add media']",
					"button[aria-label*='Add a video']",
					"button[aria-label*='Media']"
				],
				maxImages: 9,
				filled,
				onUploading: async (isVideo) => {
					await report("uploading_assets", isVideo ? "Attaching video to LinkedIn post…" : "Attaching images to LinkedIn post…");
				}
			});
			highlightButtonBySelectorOrText(doc, this.publishButtonSelectors, [
				"Post",
				"动态",
				"发布"
			]);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/reddit.ts
	var redditAdapter = {
		platformId: "reddit",
		displayName: "Reddit",
		loginUrlHints: ["/login", "/register"],
		loginSelectors: ["shreddit-login", "input[name='username']"],
		publishButtonSelectors: [
			"r-post-form-submit-button button",
			"button#submit-post-button",
			"button[slot='submit-button']"
		],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			await report("filling_content", "Filling Reddit title and post body…");
			await fillControlledTitleField({
				doc,
				selectors: [
					"post-composer-title textarea[name='title']",
					"faceplate-textarea-input[name='title'] textarea",
					"textarea[name='title']",
					"input[name='title']"
				],
				title: payload.title,
				maxLength: 300,
				filled,
				missing
			});
			const bodyEl = await waitForAnySelector(doc, [
				"div[name='body'][role='textbox'][contenteditable='true']",
				"shreddit-composer [contenteditable='true']",
				"div[role='textbox'][contenteditable='true']",
				"textarea[name='body']",
				"[contenteditable='true']"
			], 16e3);
			const cleanHtml = unwrapSectionContainer(payload.bodyHtml);
			recordFillResult(bodyEl ? await execRichContent(doc, bodyEl, cleanHtml, payload.plainText || payload.bodyMarkdown) : false, "body", filled, missing);
			await attachOptionalMedia({
				doc,
				assets,
				videoSelectors: ["input[type='file'][accept*='video']", "input[type='file']"],
				imageSelectors: ["input[type='file'][accept*='image']", "input[type='file']"],
				triggerSelectors: ["post-composer-toolbar-button-video", "post-composer-toolbar-button-image"],
				maxImages: 4,
				filled,
				onUploading: async (isVideo) => {
					await report("uploading_assets", isVideo ? "Attaching video to Reddit post…" : "Attaching media to Reddit post…");
				}
			});
			highlightPublishButton(doc, this.publishButtonSelectors);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/wechat-official.ts
	function resolveBodyElement(doc, el) {
		if (el instanceof HTMLIFrameElement && el.contentDocument?.body) return {
			targetDoc: el.contentDocument,
			targetEl: el.contentDocument.body
		};
		return {
			targetDoc: doc,
			targetEl: el
		};
	}
	var wechatOfficialAdapter = {
		platformId: "wechat_official",
		displayName: "WeChat Official Account",
		loginUrlHints: ["/cgi-bin/loginpage", "/cgi-bin/bizlogin"],
		loginSelectors: [
			".login_frame",
			".login__type__container__scan",
			"form[name='login']",
			".weui-desktop-account__login"
		],
		publishButtonSelectors: [
			"button.mass_send",
			"#js_send button",
			"#js_submit button"
		],
		resolveNextNavigationUrl(_doc, url) {
			if (!url.includes("mp.weixin.qq.com") || url.includes("appmsg_edit")) return null;
			const match = /[?&]token=([^&]+)/u.exec(url);
			if (!match?.[1]) return null;
			return `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&token=${encodeURIComponent(match[1])}&lang=zh_CN`;
		},
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			await report("filling_content", "Filling WeChat article title, digest, and rich HTML…");
			if (payload.title) {
				const titlePm = await waitForAnySelector(doc, [".title-editor__input .ProseMirror[contenteditable='true']", "#title"], 16e3);
				const truncatedTitle = payload.title.slice(0, 64);
				let titleOk = false;
				if (titlePm instanceof HTMLInputElement || titlePm instanceof HTMLTextAreaElement) titleOk = setControlledInputValue(titlePm, truncatedTitle);
				else if (titlePm) titleOk = await execRichContent(doc, titlePm, "", truncatedTitle);
				recordFillResult(titleOk, "title", filled, missing);
			}
			const digestEl = queryFirst(doc, [
				"#js_description",
				"textarea[name='digest']",
				"textarea[placeholder*='摘要']"
			]);
			if (digestEl && payload.digest) {
				setControlledInputValue(digestEl, payload.digest);
				filled.push("digest");
			}
			const bodyEl = await waitForAnySelector(doc, [
				"#edui1_iframeholder .ProseMirror[contenteditable='true']",
				".edui-editor-iframeholder .ProseMirror[contenteditable='true']",
				"#edui1_iframeholder iframe",
				"iframe#ueditor_0",
				".edui-body-container[contenteditable='true']"
			], 16e3);
			recordFillResult(bodyEl ? await (async () => {
				const { targetDoc, targetEl } = resolveBodyElement(doc, bodyEl);
				return execRichContent(targetDoc, targetEl, unwrapSectionContainer(payload.bodyHtml), payload.plainText);
			})() : false, "body", filled, missing);
			await attachOptionalImages({
				doc,
				selectors: ["input[type='file'][accept*='image']", "input[type='file']"],
				assets: assets.filter((a) => a.mimeType.startsWith("image/")),
				maxCount: 1,
				fieldName: "cover",
				filled,
				onUploading: async () => {
					await report("uploading_assets", "Attaching cover image…");
				}
			});
			highlightPublishButton(doc, this.publishButtonSelectors);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/x.ts
	function selectAssetsByIds(allAssets, assetIds, limit) {
		if (assetIds.length === 0) return [];
		const wanted = new Set(assetIds);
		return allAssets.filter((a) => wanted.has(a.assetId)).slice(0, limit);
	}
	function resolveComposeScope(doc) {
		return doc.querySelector("[role='dialog']") ?? doc;
	}
	function findComposerEditorAt(doc, idx) {
		const scope = resolveComposeScope(doc);
		const textareas = queryAllShadow(scope, "textarea[placeholder*='happening']");
		if (textareas[idx]) return textareas[idx];
		return queryFirst(scope, [
			`[data-testid='tweetTextarea_${idx}'][contenteditable='true']`,
			`[data-testid='tweetTextarea_${idx}'] [contenteditable='true']`,
			`[data-testid='tweetTextarea_${idx}']`,
			".public-DraftEditor-content[contenteditable='true']"
		]);
	}
	function waitUntilXReady(probe, timeoutMs) {
		const immediate = probe();
		if (immediate) return Promise.resolve(immediate);
		const deadline = Date.now() + timeoutMs;
		return new Promise((resolve) => {
			const tick = () => {
				const found = probe();
				if (found || Date.now() >= deadline) {
					resolve(found);
					return;
				}
				setTimeout(tick, 140);
			};
			setTimeout(tick, 140);
		});
	}
	async function openNextXThreadSlot(doc, idx) {
		const addBtn = await waitUntilXReady(() => {
			const btn = queryFirst(resolveComposeScope(doc), [
				"button[aria-label='Add another post']",
				"button[aria-label='Add post']",
				"[data-testid='addButton']"
			]);
			return btn && !btn.disabled ? btn : null;
		}, 5e3);
		if (!addBtn) return false;
		addBtn.click();
		return await waitUntilXReady(() => findComposerEditorAt(doc, idx), 6e3) !== null;
	}
	async function attachXSegmentAssets(ctx) {
		const segAssets = ctx.seg.assetIds.length > 0 ? selectAssetsByIds(ctx.assets, ctx.seg.assetIds, 4) : ctx.idx === 0 ? ctx.assets.slice(0, 4) : [];
		if (segAssets.length === 0) return;
		const video = segAssets.find((a) => a.mimeType.startsWith("video/"));
		const chosen = video ? [video] : segAssets.slice(0, 4);
		const inputs = queryAllShadow(resolveComposeScope(ctx.doc), "input[type='file'][accept*='video'], input[data-testid='fileInput']");
		const fileInput = inputs[ctx.idx] ?? inputs.at(-1);
		if (!fileInput) return;
		await ctx.report("uploading_assets", `Attaching ${chosen.length} media file(s) to X post #${ctx.idx + 1}…`);
		attachFilesToInput(fileInput, chosen);
		ctx.filled.push(video ? `video_${ctx.idx + 1}` : `images_${ctx.idx + 1}`);
		await sleep(video ? 1200 : 800);
	}
	async function fillXSegment(ctx) {
		if (ctx.idx > 0) {
			if (!await openNextXThreadSlot(ctx.doc, ctx.idx)) {
				ctx.missing.push(`thread_${ctx.idx + 1}`);
				return false;
			}
		} else await waitForAnySelector(ctx.doc, [
			"[role='dialog'] textarea[placeholder*='happening']",
			"textarea[placeholder*='happening']",
			"[data-testid='tweetTextarea_0'][contenteditable='true']",
			"[data-testid='tweetTextarea_0']"
		], 18e3);
		const editor = findComposerEditorAt(ctx.doc, ctx.idx);
		const fieldName = ctx.idx === 0 ? "post" : `thread_${ctx.idx + 1}`;
		let ok = false;
		if (editor instanceof HTMLTextAreaElement) ok = setControlledInputValue(editor, ctx.seg.text);
		else if (editor) ok = await pasteRichContent(ctx.doc, editor, "", ctx.seg.text);
		recordFillResult(ok, fieldName, ctx.filled, ctx.missing);
		await attachXSegmentAssets(ctx);
		return true;
	}
	var xAdapter = {
		platformId: "x",
		displayName: "X",
		loginUrlHints: ["/i/flow/login", "/login"],
		loginSelectors: ["input[autocomplete='username']", "[data-testid='LoginForm_Login_Button']"],
		publishButtonSelectors: ["[data-testid='tweetButton']", "[data-testid='tweetButtonInline']"],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			const segments = payload.threadItems.length > 0 ? payload.threadItems : [{
				id: "single",
				text: payload.plainText,
				assetIds: payload.assetIds
			}];
			await report("filling_content", `Filling X composer (${segments.length} post${segments.length > 1 ? "s" : ""})…`);
			await segments.reduce((chain, seg, idx) => chain.then((ok) => ok ? fillXSegment({
				doc,
				seg,
				idx,
				assets,
				report,
				filled,
				missing
			}) : false), Promise.resolve(true));
			const labels = segments.length > 1 ? [
				"Post all",
				"全部发布",
				"Post",
				"发布"
			] : ["Post", "发布"];
			highlightButtonBySelectorOrText(doc, this.publishButtonSelectors, labels);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/xiaohongshu.ts
	var XHS_TITLE_SELECTORS = [
		"input[placeholder*='填写标题']",
		".d-text input",
		"input.d-text",
		"input[maxlength='20']"
	];
	var XHS_BODY_SELECTORS = [
		".tiptap.ProseMirror[contenteditable='true']",
		".tiptap.ProseMirror",
		"#quillEditor .ql-editor",
		"#post-textarea",
		"[contenteditable='true'][data-placeholder*='正文']"
	];
	async function switchCreatorTab(doc, labelKeyword) {
		await waitForAnySelector(doc, [
			".creator-tab",
			"[role='tab']",
			".tab-item",
			"span.title"
		], 1e4);
		const candidates = doc.querySelectorAll(".creator-tab, [role='tab'], .tab-item, span.title, div.title");
		for (let i = 0; i < candidates.length; i += 1) {
			const el = candidates[i];
			if ((el.textContent ?? "").trim() === labelKeyword || (el.textContent ?? "").includes(labelKeyword)) {
				(el.closest(".creator-tab, [role='tab'], .tab-item, button") ?? el).click();
				return true;
			}
		}
		return false;
	}
	async function uploadInitialMedia(ctx) {
		const videoAsset = ctx.assets.find((a) => a.mimeType.startsWith("video/"));
		const imageAssets = ctx.assets.filter((a) => a.mimeType.startsWith("image/"));
		if (!videoAsset && imageAssets.length === 0) {
			await switchCreatorTab(ctx.doc, "上传图文");
			return {
				status: "fallback_copied",
				filledFields: [],
				missingFields: [
					"images",
					"title",
					"body"
				],
				stepMessage: "Xiaohongshu requires at least 1 image or video before title/body fields appear; text copied to clipboard."
			};
		}
		const mode = videoAsset ? {
			tab: "上传视频",
			acceptSel: "input[type='file'][accept*='mp4']",
			field: "video",
			chosen: [videoAsset],
			message: `Uploading video ${videoAsset.fileName} to Xiaohongshu…`,
			waitMs: 1800
		} : {
			tab: "上传图文",
			acceptSel: "input[type='file'][accept*='image']",
			field: "images",
			chosen: imageAssets.slice(0, 18),
			message: `Uploading ${Math.min(imageAssets.length, 18)} image(s) to Xiaohongshu…`,
			waitMs: 1500
		};
		await switchCreatorTab(ctx.doc, mode.tab);
		await sleep(650);
		const fileInput = await waitForAnySelector(ctx.doc, [
			"input.upload-input[type='file']",
			mode.acceptSel,
			"input[type='file']"
		], 15e3);
		if (!fileInput) {
			ctx.missing.push(mode.field);
			return null;
		}
		await ctx.report("uploading_assets", mode.message);
		attachFilesToInput(fileInput, mode.chosen);
		ctx.filled.push(mode.field);
		await sleep(mode.waitMs);
		return null;
	}
	var xiaohongshuAdapter = {
		platformId: "xiaohongshu",
		displayName: "Xiaohongshu",
		loginUrlHints: ["/login"],
		loginSelectors: [
			".login-box-container",
			".qrcode-img",
			"input[placeholder*='手机号']"
		],
		publishButtonSelectors: [
			"button.publishBtn",
			"button[class*='publish']",
			"button[class*='submit']"
		],
		async fill(doc, payload, assets, report) {
			const filled = [];
			const missing = [];
			if (!Boolean(queryFirst(doc, XHS_TITLE_SELECTORS) || queryFirst(doc, XHS_BODY_SELECTORS))) {
				const blocked = await uploadInitialMedia({
					doc,
					assets,
					report,
					filled,
					missing
				});
				if (blocked) return blocked;
			}
			await report("filling_content", "Filling Xiaohongshu title, body, and topics…");
			await fillControlledTitleField({
				doc,
				selectors: XHS_TITLE_SELECTORS,
				title: payload.title,
				maxLength: 20,
				filled,
				missing
			});
			const bodyEl = await waitForAnySelector(doc, XHS_BODY_SELECTORS, 16e3);
			const tagsSuffix = payload.tags.length > 0 ? `\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
			const fullText = `${payload.plainText.trim()}${tagsSuffix}`.trim();
			if (fullText) recordFillResult(bodyEl ? await execRichContent(doc, bodyEl, "", fullText) : false, "body", filled, missing);
			highlightPublishButton(doc, this.publishButtonSelectors);
			return buildAdapterOutcome(filled, missing, this.displayName);
		}
	};
	// browser-extensions/knovum-publish/src/adapters/platforms/youtube.ts
	function buildYoutubeDescription(payload) {
		const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
		return `${payload.plainText.trim()}${tagsLine}`.slice(0, 5e3).trim();
	}
	async function fillStudioVideoUpload(ctx) {
		const filled = [];
		const missing = [];
		const { doc, payload } = ctx;
		if (!queryFirst(doc, ["ytcp-uploads-file-picker input[type='file']", "ytcp-uploads-dialog input[name='Filedata']"])) {
			await ctx.report("opening_browser", "Opening YouTube Studio upload dialog…");
			(await waitForAnySelector(doc, [
				"ytcp-icon-button[aria-label='上传视频']",
				"ytcp-icon-button[aria-label='Upload videos']",
				"#upload-icon",
				"#create-icon"
			], 1e4))?.click();
			await sleep(900);
		}
		const fileInput = await waitForAnySelector(doc, [
			"ytcp-uploads-file-picker input[type='file'][name='Filedata']",
			"ytcp-uploads-dialog input[type='file'][name='Filedata']",
			"ytcp-uploads-dialog input[type='file']"
		], 14e3);
		if (!fileInput) return buildAdapterOutcome(filled, ["video"], "YouTube");
		await ctx.report("uploading_assets", `Uploading video ${ctx.video.fileName} to YouTube Studio…`);
		attachFilesToInput(fileInput, [ctx.video]);
		filled.push("video");
		await sleep(1800);
		await ctx.report("filling_content", "Filling YouTube video title, description, and thumbnail…");
		const titleBox = await waitForAnySelector(doc, ["#title-textarea #textbox[contenteditable='true']", "ytcp-video-title #textbox[contenteditable='true']"], 16e3);
		if (payload.title) recordFillResult(titleBox ? await execRichContent(doc, titleBox, "", payload.title.slice(0, 100)) : false, "title", filled, missing);
		const descBox = await waitForAnySelector(doc, ["#description-textarea #textbox[contenteditable='true']", "ytcp-video-description #textbox[contenteditable='true']"], 1e4);
		const descText = buildYoutubeDescription(payload);
		if (descText) recordFillResult(descBox ? await execRichContent(doc, descBox, "", descText) : false, "description", filled, missing);
		await attachOptionalImages({
			doc,
			selectors: ["ytcp-uploads-dialog input#file-loader[type='file']", "input#file-loader[type='file'][accept*='image']"],
			assets: ctx.images,
			maxCount: 1,
			fieldName: "thumbnail",
			filled,
			onUploading: async () => {
				await ctx.report("uploading_assets", "Attaching custom thumbnail in YouTube Studio…");
			}
		});
		highlightButtonBySelectorOrText(doc, ["ytcp-uploads-dialog #done-button", "ytcp-uploads-dialog #next-button"]);
		return buildAdapterOutcome(filled, missing, "YouTube");
	}
	async function fillCommunityPost(ctx) {
		const filled = [];
		const missing = [];
		const { doc, payload } = ctx;
		await ctx.report("filling_content", "Filling YouTube community post…");
		const placeholder = queryFirst(doc, ["ytd-backstage-post-dialog-renderer #commentbox-placeholder", "#commentbox-placeholder"]);
		if (placeholder) {
			placeholder.click();
			await sleep(450);
		}
		const editor = await waitForAnySelector(doc, [
			"ytd-backstage-post-dialog-renderer #contenteditable-root[contenteditable='true']",
			"#contenteditable-root[contenteditable='true']",
			"ytcp-post-creation #textbox[contenteditable='true']",
			"[role='textbox'][contenteditable='true']"
		], 14e3);
		const text = buildYoutubeDescription({
			...payload,
			plainText: payload.title ? `${payload.title}\n\n${payload.plainText}` : payload.plainText
		});
		recordFillResult(editor ? await execRichContent(doc, editor, "", text) : false, "body", filled, missing);
		if (ctx.images.length > 0) {
			let imgInput = queryFirst(doc, ["input[type='file'][accept*='image']"]);
			if (!imgInput) {
				queryFirst(doc, ["button[aria-label='添加图片']", "button[aria-label='Add image']"])?.click();
				await sleep(500);
				imgInput = await waitForAnySelector(doc, ["input[type='file'][accept*='image']"], 5e3);
			}
			if (imgInput) {
				await ctx.report("uploading_assets", "Attaching image to YouTube community post…");
				attachFilesToInput(imgInput, [ctx.images[0]]);
				filled.push("images");
			}
		}
		highlightButtonBySelectorOrText(doc, [
			"#submit-button button",
			"button[aria-label='发布']",
			"button[aria-label='Post']"
		], ["发布", "Post"]);
		return buildAdapterOutcome(filled, missing, "YouTube");
	}
	// browser-extensions/knovum-publish/src/adapters/registry.ts
	var ADAPTER_BY_ID = new Map([
		wechatOfficialAdapter,
		xiaohongshuAdapter,
		{
			platformId: "zhihu",
			displayName: "Zhihu",
			loginUrlHints: ["/signin"],
			loginSelectors: [".SignFlow", ".Login-content"],
			publishButtonSelectors: [".PublishPanel-triggerButton", "button.Button--primary"],
			async fill(doc, payload, assets, report) {
				const filled = [];
				const missing = [];
				await report("filling_content", "Filling Zhihu article title and rich content…");
				await fillControlledTitleField({
					doc,
					selectors: [".WriteIndex-titleInput textarea", "textarea[placeholder*='请输入标题']"],
					title: payload.title,
					filled,
					missing
				});
				const bodyEl = await waitForAnySelector(doc, [
					".public-DraftEditor-content[contenteditable='true']",
					".ProseMirror[contenteditable='true']",
					"[contenteditable='true']"
				], 15e3);
				recordFillResult(bodyEl ? await pasteRichContent(doc, bodyEl, payload.bodyHtml, payload.plainText) : false, "body", filled, missing);
				await attachOptionalImages({
					doc,
					selectors: [".WriteCoverV2-uploadInput", "input[type='file'][accept*='image']"],
					assets: assets.filter((a) => a.mimeType.startsWith("image/")),
					maxCount: 1,
					fieldName: "cover",
					filled,
					onUploading: async () => {
						await report("uploading_assets", "Attaching cover image to Zhihu…");
					}
				});
				highlightPublishButton(doc, this.publishButtonSelectors);
				return buildAdapterOutcome(filled, missing, this.displayName);
			}
		},
		juejinAdapter,
		csdnAdapter,
		xAdapter,
		linkedinAdapter,
		redditAdapter,
		{
			platformId: "youtube",
			displayName: "YouTube",
			loginUrlHints: ["accounts.google.com"],
			loginSelectors: ["input[type='email']", "form[action*='signin']"],
			publishButtonSelectors: [
				"ytcp-uploads-dialog #done-button",
				"ytcp-uploads-dialog #next-button",
				"button[aria-label='发布']",
				"button[aria-label='Post']"
			],
			resolveNextNavigationUrl(_doc, url, job) {
				if (!job.assets.some((a) => a.mimeType.startsWith("video/")) && url.includes("studio.youtube.com")) return "https://www.youtube.com/my_community";
				return null;
			},
			async fill(doc, payload, assets, report) {
				const video = assets.find((a) => a.mimeType.startsWith("video/"));
				const images = assets.filter((a) => a.mimeType.startsWith("image/"));
				if (video) return fillStudioVideoUpload({
					doc,
					payload,
					video,
					images,
					report
				});
				return fillCommunityPost({
					doc,
					payload,
					images,
					report
				});
			}
		}
	].map((adapter) => [adapter.platformId, adapter]));
	function getPlatformDomAdapter(platformId) {
		return ADAPTER_BY_ID.get(platformId);
	}
	// browser-extensions/knovum-publish/src/adapters/runner.ts
	var BANNER_ID = "knovum-publish-assistant-banner";
	function showStatusBanner(doc, message, tone) {
		const existing = doc.getElementById(BANNER_ID);
		const banner = existing ?? doc.createElement("div");
		banner.id = BANNER_ID;
		const dotColor = tone === "success" ? "#22C55E" : tone === "warn" ? "#F59E0B" : "#60A5FA";
		banner.style.cssText = [
			"position:fixed",
			"top:16px",
			"right:16px",
			"z-index:2147483647",
			"display:flex",
			"align-items:center",
			"gap:8px",
			"background:rgba(24,25,28,0.88)",
			"backdrop-filter:blur(16px)",
			"-webkit-backdrop-filter:blur(16px)",
			"border:1px solid rgba(255,255,255,0.12)",
			"color:#F5F5F7",
			"padding:8px 12px",
			"border-radius:999px",
			"font:500 12.5px/1.35 -apple-system,BlinkMacSystemFont,PingFang SC,Segoe UI,sans-serif",
			"box-shadow:0 10px 30px rgba(0,0,0,0.24)",
			"max-width:380px",
			"transition:opacity 180ms ease"
		].join(";");
		banner.textContent = "";
		const dot = doc.createElement("span");
		dot.style.cssText = `width:7px;height:7px;border-radius:999px;flex-shrink:0;background:${dotColor};`;
		const text = doc.createElement("span");
		text.textContent = `Knovum · ${message}`;
		const close = doc.createElement("button");
		close.type = "button";
		close.textContent = "×";
		close.style.cssText = "border:0;background:transparent;color:rgba(245,245,247,0.65);cursor:pointer;font-size:15px;line-height:1;padding:0 2px;margin-left:2px;";
		close.addEventListener("click", () => banner.remove(), { once: true });
		banner.append(dot, text, close);
		if (!existing && doc.body) doc.body.appendChild(banner);
		if (tone !== "info") setTimeout(() => banner.remove(), 7e3);
	}
	function isLoginRequired(adapter, doc, url) {
		return adapter.loginUrlHints.some((hint) => url.includes(hint)) || Boolean(queryFirst(doc, adapter.loginSelectors));
	}
	async function waitForLoginClear(adapter, doc, deadline) {
		if (!isLoginRequired(adapter, doc, doc.location?.href ?? "")) return true;
		if (Date.now() >= deadline) return false;
		await sleep(1e3);
		return waitForLoginClear(adapter, doc, deadline);
	}
	async function handleLoginGate(adapter, job, doc, report) {
		if (!isLoginRequired(adapter, doc, doc.location?.href ?? "")) return null;
		const waitMsg = `Please sign in to ${adapter.displayName}; Knovum will auto-fill once the editor loads.`;
		showStatusBanner(doc, waitMsg, "warn");
		await report("waiting_login", waitMsg);
		if (await waitForLoginClear(adapter, doc, Date.now() + 18e4)) return null;
		await copyFallbackToClipboard(job.payload.bodyHtml, job.payload.plainText);
		const timeoutMsg = "Sign-in timed out. Formatted content copied to clipboard.";
		showStatusBanner(doc, timeoutMsg, "warn");
		await report("fallback_copied", timeoutMsg);
		return {
			status: "fallback_copied",
			filledFields: [],
			missingFields: ["login"],
			stepMessage: timeoutMsg
		};
	}
	async function maybeNavigateToEditor(adapter, doc, job, report) {
		const currentUrl = doc.location?.href ?? "";
		const nextUrl = adapter.resolveNextNavigationUrl?.(doc, currentUrl, job) ?? null;
		if (!nextUrl || nextUrl === currentUrl) return null;
		showStatusBanner(doc, "Opening editor…", "info");
		await report("opening_browser", "Navigating to platform editor…");
		doc.location.href = nextUrl;
		return {
			status: "ready_to_publish",
			filledFields: [],
			missingFields: [],
			stepMessage: "Navigating to platform editor…"
		};
	}
	async function runPublishAdapter(job, report = () => void 0, doc = document) {
		const adapter = getPlatformDomAdapter(job.platformId);
		if (!adapter) {
			const message = `No DOM adapter registered for ${job.platformId}`;
			await report("failed", message);
			return {
				status: "failed",
				filledFields: [],
				missingFields: [],
				stepMessage: message
			};
		}
		const redirected = await maybeNavigateToEditor(adapter, doc, job, report);
		if (redirected) return redirected;
		const loginBlocked = await handleLoginGate(adapter, job, doc, report);
		if (loginBlocked) return loginBlocked;
		showStatusBanner(doc, `Filling ${adapter.displayName}…`, "info");
		const hydratedPayload = hydratePayloadInlineAssets(job.payload, job.assets);
		const outcome = await adapter.fill(doc, hydratedPayload, job.assets, report);
		if (outcome.status === "fallback_copied" || outcome.missingFields.length > 0) await copyFallbackToClipboard(hydratedPayload.bodyHtml, hydratedPayload.plainText);
		showStatusBanner(doc, outcome.stepMessage, outcome.status === "ready_to_publish" ? "success" : "warn");
		await report(outcome.status, outcome.stepMessage);
		return outcome;
	}
	if (typeof globalThis !== "undefined") globalThis.knovumRunPublishAdapter = (job, report) => runPublishAdapter(job, report, document);
	exports.runPublishAdapter = runPublishAdapter;
	return exports;
})({});
