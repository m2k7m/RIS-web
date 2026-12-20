import { buildEngineLinks } from "./engines.js";
import {
	addHistory,
	clearHistory,
	isHistoryEnabled,
	loadValidHistory,
	readHistory,
	removeHistory,
	setHistoryEnabled,
} from "./history.js";
import { initLanguagePicker, isolate, t } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const MAX_BYTES = 20 * 1024 * 1024;
const YANDEX_ENDPOINT =
	"https://yandex.com/images-apphost/image-download?cbird=111&images_avatars_size=preview&images_avatars_namespace=images-cbir";
const CATBOX_ENDPOINT = "https://catbox.moe/user/api.php";
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|tiff?|heic|heif|avif|svg)$/i;
const MIME = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
	bmp: "image/bmp",
	tif: "image/tiff",
	tiff: "image/tiff",
	heic: "image/heic",
	heif: "image/heif",
	avif: "image/avif",
	svg: "image/svg+xml",
};

const els = {
	dropZone: $("drop-zone"),
	fileInput: $("file-input"),
	fileSelected: $("file-selected"),
	imageUrl: $("image-url"),
	pasteClipboard: $("paste-clipboard"),
	sourceError: $("source-error"),
	previewSection: $("preview-section"),
	previewImage: $("preview-image"),
	imageMeta: $("image-meta"),
	imageState: $("image-state"),
	search: $("search"),
	enginesSection: $("engines-section"),
	engineList: $("engine-list"),
	step2: $("step2"),
	step3: $("step3"),
	historyToggle: $("history-toggle"),
	historyClear: $("history-clear"),
	historyEmpty: $("history-empty"),
	historyList: $("history-list"),
};

const state = {
	file: null,
	objectUrl: null,
	imageUrl: null,
	previewUrl: null,
	name: "",
	width: 0,
	height: 0,
	sizeMB: 0,
	previewStatus: "idle",
	links: [],
	busy: false,
};

let sourceError = null;
let historyEnabled = true;
let historyItems = [];
let historyQueue = Promise.resolve();
let previewToken = 0;
let urlTimer;

function onLanguageChange() {
	setSourceError(sourceError);
	renderPreview();
	renderFileSelected();
	renderSearchButton();
	renderEngines();
	renderHistory();
}

function bindEvents() {
	els.dropZone.addEventListener("click", () => {
		if (state.busy) return;
		els.fileInput.value = "";
		els.fileInput.click();
	});
	els.fileInput.addEventListener("change", () => {
		const file = els.fileInput.files?.[0];
		els.fileInput.value = "";
		if (file) prepareFile(file);
	});

	for (const type of ["dragenter", "dragover"]) {
		els.dropZone.addEventListener(type, (event) => {
			event.preventDefault();
			if (!state.busy) els.dropZone.classList.add("dragover");
		});
	}
	for (const type of ["dragleave", "drop"]) {
		els.dropZone.addEventListener(type, (event) => {
			event.preventDefault();
			els.dropZone.classList.remove("dragover");
		});
	}
	els.dropZone.addEventListener("drop", (event) => {
		const file = event.dataTransfer?.files?.[0];
		if (file) prepareFile(file);
	});
	window.addEventListener("dragover", (event) => event.preventDefault());
	window.addEventListener("drop", (event) => event.preventDefault());
	document.addEventListener("paste", (event) => {
		const clipboard = event.clipboardData;
		if (state.busy || event.defaultPrevented || !clipboard) return;
		const file = Array.from(clipboard.files).find(isImageFile)
			?? Array.from(clipboard.items ?? [])
				.find(
					(item) => item.kind === "file" && item.type.startsWith("image/"),
				)
				?.getAsFile();
		if (!file) return;
		event.preventDefault();
		prepareFile(file);
	});

	els.imageUrl.addEventListener("input", () => {
		clearTimeout(urlTimer);
		setSourceError();
		const raw = els.imageUrl.value.trim();
		const url = cleanUrl(raw);
		if (url && !state.file && url === state.imageUrl) return;
		if (state.previewUrl && (raw || !state.file)) {
			resetSource();
		} else {
			sync();
		}
		if (!url) return;
		urlTimer = setTimeout(() => {
			if (!state.busy) prepareUrl(url);
		}, 500);
	});
	els.imageUrl.addEventListener("keydown", (event) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		void runSearch();
	});
	els.pasteClipboard.addEventListener("click", async () => {
		try {
			const source = await readClipboardSource();
			if (state.busy) return;
			if (source instanceof File) {
				prepareFile(source);
				return;
			}
			const url = cleanUrl(source);
			if (!url) {
				setSourceError("source.invalidUrl");
				return;
			}
			els.imageUrl.value = url;
			setSourceError();
			if (state.file || url !== state.imageUrl) prepareUrl(url);
		} catch {
			if (!state.busy) setSourceError("source.pasteFailed");
		}
	});
	els.search.addEventListener("click", () => void runSearch());
	els.historyToggle.addEventListener("click", async () => {
		historyEnabled = !historyEnabled;
		setHistoryEnabled(historyEnabled);
		if (historyEnabled) {
			historyItems = await loadValidHistory();
		}
		renderHistory();
	});
	els.historyClear.addEventListener("click", () => {
		clearHistory();
		historyItems = [];
		renderHistory();
	});
	window.addEventListener("pagehide", () => {
		if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
	});
}

function sync() {
	els.dropZone.disabled = state.busy;
	els.imageUrl.disabled = state.busy;
	els.pasteClipboard.disabled = state.busy;
	renderSearchButton();
	renderFileSelected();
	els.step2.classList.toggle("active", !!state.previewUrl);
	els.step3.classList.toggle("active", state.links.length > 0);
}

function renderSearchButton() {
	const hasInput = !!state.file || els.imageUrl.value.trim().length > 0;
	els.search.disabled = state.busy || !hasInput;
	els.search.textContent = state.busy ? t("search.busy") : t("search.button");
}

function renderFileSelected() {
	els.fileSelected.textContent = state.file
		? t("source.selectedName", { name: isolate(state.file.name) })
		: "";
}

function setSourceError(key = null) {
	sourceError = key;
	els.sourceError.textContent = key ? t(key) : "";
}

function renderPreview() {
	const hasPreview = !!state.previewUrl || !!state.imageUrl;
	els.previewSection.hidden = !hasPreview;
	if (!hasPreview) return;
	els.previewImage.alt = t("preview.alt", { name: state.name });
	const hasDimensions = state.width > 0 && state.height > 0;
	els.imageMeta.hidden = !hasDimensions;
	if (hasDimensions) {
		els.imageMeta.textContent = t(
			state.sizeMB ? "preview.metadataSize" : "preview.metadata",
			{ width: state.width, height: state.height, size: state.sizeMB },
		);
	}
	const invalid = state.previewStatus === "invalid";
	els.imageState.classList.toggle("error-text", invalid);
	if (state.previewStatus === "loading") {
		els.imageState.textContent = t("preview.loading");
	} else if (invalid) {
		els.imageState.textContent = t("preview.invalidImage");
	} else {
		els.imageState.textContent = "";
	}
}

function renderEngines() {
	els.engineList.replaceChildren();
	const links = state.links;
	els.enginesSection.hidden = links.length === 0;
	els.search.hidden = links.length > 0;
	if (!links.length) return;
	const fragment = document.createDocumentFragment();
	for (const engine of links) {
		const card = document.createElement("a");
		card.className = "engine-card";
		card.href = engine.href;
		card.target = "_blank";
		card.rel = "noopener noreferrer";
		card.setAttribute("aria-label", t("search.open", { engine: engine.name }));
		const icon = document.createElement("img");
		icon.className = "engine-logo";
		icon.src = engine.icon;
		icon.alt = "";
		icon.loading = "lazy";
		const text = document.createElement("span");
		text.className = "engine-text";
		const name = document.createElement("strong");
		name.textContent = engine.name;
		const host = document.createElement("span");
		host.textContent = engine.host;
		text.append(name, host);
		const arrow = document.createElement("span");
		arrow.className = "engine-arrow";
		arrow.setAttribute("aria-hidden", "true");
		arrow.textContent = "↗";
		card.append(icon, text, arrow);
		fragment.append(card);
	}
	els.engineList.append(fragment);
}

function prepareFile(file) {
	if (state.busy) return;
	if (!isImageFile(file)) {
		setSourceError("source.notImage");
		return;
	}
	if (file.size > MAX_BYTES) {
		setSourceError("source.tooLarge");
		return;
	}
	clearTimeout(urlTimer);
	clearFileSelection();
	const objectUrl = URL.createObjectURL(file);
	state.file = file;
	state.objectUrl = objectUrl;
	state.imageUrl = null;
	state.previewUrl = objectUrl;
	state.name = file.name;
	state.sizeMB = Number((file.size / 1024 / 1024).toFixed(2));
	state.links = [];
	els.imageUrl.value = "";
	renderEngines();
	setSourceError();
	sync();
	void loadPreview(objectUrl);
}

function prepareUrl(rawUrl) {
	const url = cleanUrl(rawUrl);
	if (!url) {
		setSourceError("source.invalidUrl");
		return false;
	}
	clearTimeout(urlTimer);
	clearFileSelection();
	state.imageUrl = url;
	state.previewUrl = url;
	state.name = labelForUrl(url);
	state.sizeMB = 0;
	state.links = [];
	els.imageUrl.value = url;
	renderEngines();
	setSourceError();
	sync();
	void loadPreview(url);
	return true;
}

async function loadPreview(url) {
	const token = ++previewToken;
	state.width = 0;
	state.height = 0;
	state.previewStatus = "loading";
	els.previewImage.hidden = true;
	els.previewImage.removeAttribute("src");
	renderPreview();
	const result = await probeImage(url);
	if (token !== previewToken) return;
	if (result) {
		state.width = result.width;
		state.height = result.height;
		state.previewStatus = "ready";
		els.previewImage.src = url;
		els.previewImage.hidden = false;
	} else {
		state.previewStatus = "invalid";
	}
	renderPreview();
}

function resetSource() {
	clearTimeout(urlTimer);
	clearFileSelection();
	state.imageUrl = null;
	state.previewUrl = null;
	state.name = "";
	state.width = 0;
	state.height = 0;
	state.sizeMB = 0;
	state.previewStatus = "idle";
	state.links = [];
	previewToken++;
	els.previewImage.removeAttribute("src");
	els.previewImage.hidden = true;
	renderEngines();
	renderPreview();
	sync();
}

function clearFileSelection() {
	if (state.objectUrl) {
		URL.revokeObjectURL(state.objectUrl);
		state.objectUrl = null;
	}
	state.file = null;
}

async function runSearch() {
	if (state.busy || state.links.length) return;
	const searchHadFocus = document.activeElement === els.search;
	clearTimeout(urlTimer);
	const inputUrl = currentUrl();
	const hasFile = !!state.file;
	if (!hasFile && !inputUrl) {
		setSourceError(
			els.imageUrl.value.trim() ? "source.invalidUrl" : "source.empty",
		);
		return;
	}
	if (!hasFile && state.imageUrl !== inputUrl) {
		if (!prepareUrl(inputUrl)) return;
	}
	setSourceError();
	state.busy = true;
	sync();
	try {
		let url = state.imageUrl;
		if (hasFile && !url) {
			try {
				url = await uploadToYandex(state.file);
			} catch {
				try {
					url = await uploadToCatbox(state.file);
				} catch {
					setSourceError("source.uploadFailed");
					return;
				}
			}
			state.imageUrl = url;
		}
		if (!url) {
			setSourceError("source.uploadFailed");
			return;
		}
		state.links = buildEngineLinks(url);
		renderEngines();
		if (searchHadFocus && document.activeElement === document.body) {
			els.engineList.firstElementChild?.focus({ preventScroll: true });
		}
		els.enginesSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
		if (historyEnabled) void saveHistoryEntry(url, state.name);
	} finally {
		state.busy = false;
		sync();
	}
}

function saveHistoryEntry(url, name) {
	historyQueue = historyQueue
		.then(async () => {
			const saved = await addHistory({ u: url, n: name });
			if (!saved) return;
			historyItems = readHistory();
			renderHistory();
		})
		.catch(() => {});
	return historyQueue;
}

function renderHistory() {
	els.historyToggle.textContent = historyEnabled
		? t("history.on")
		: t("history.off");
	els.historyToggle.setAttribute("aria-pressed", String(historyEnabled));
	const toggleTitle = historyEnabled
		? t("history.toggleOff")
		: t("history.toggleOn");
	els.historyToggle.title = toggleTitle;
	els.historyToggle.setAttribute("aria-label", toggleTitle);
	els.historyList.replaceChildren();
	const hasItems = historyEnabled && historyItems.length > 0;
	els.historyList.hidden = !hasItems;
	els.historyClear.hidden = !hasItems;
	els.historyEmpty.hidden = hasItems;
	if (!hasItems) {
		els.historyEmpty.textContent = historyEnabled
			? t("history.empty")
			: t("history.emptyOff");
		return;
	}
	const fragment = document.createDocumentFragment();
	for (const item of historyItems) fragment.append(historyCard(item));
	els.historyList.append(fragment);
}

function historyCard(item) {
	const card = document.createElement("article");
	card.className = "history-card";
	card.setAttribute("data-skeleton", "");

	const open = document.createElement("button");
	open.type = "button";
	open.className = "history-open";
	open.setAttribute("aria-label", t("history.open", { name: item.n }));
	open.addEventListener("click", () => openHistoryItem(item));

	const thumb = document.createElement("span");
	thumb.className = "history-thumb is-loading";
	const image = document.createElement("img");
	image.alt = "";
	image.loading = "lazy";
	image.referrerPolicy = "no-referrer";
	image.addEventListener("load", () => thumb.classList.remove("is-loading"), {
		once: true,
	});
	image.addEventListener("error", () => {
		removeHistory(item.u);
		historyItems = historyItems.filter((entry) => entry.u !== item.u);
		renderHistory();
	});
	image.src = item.u;
	thumb.append(image);

	const name = document.createElement("span");
	name.className = "history-name";
	name.dir = "auto";
	name.textContent = item.n;
	const host = document.createElement("span");
	host.className = "history-host";
	host.textContent = hostOf(item.u);
	open.append(thumb, name, host);

	const remove = document.createElement("button");
	remove.type = "button";
	remove.className = "history-remove";
	const icon = document.createElement("span");
	icon.className = "icon-trash";
	icon.setAttribute("aria-hidden", "true");
	remove.append(icon);
	remove.setAttribute("aria-label", t("history.remove", { name: item.n }));
	remove.addEventListener("click", (event) => {
		event.stopPropagation();
		removeHistory(item.u);
		historyItems = historyItems.filter((entry) => entry.u !== item.u);
		renderHistory();
	});

	card.append(open, remove);
	return card;
}

function openHistoryItem(item) {
	if (state.busy) return;
	els.imageUrl.value = item.u;
	prepareUrl(item.u);
	void runSearch();
}

function probeImage(url, timeout = 10000) {
	return new Promise((resolve) => {
		const image = new Image();
		let settled = false;
		let timer;
		const finish = (result) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			image.onload = null;
			image.onerror = null;
			resolve(result);
		};
		timer = setTimeout(() => finish(null), timeout);
		image.referrerPolicy = "no-referrer";
		image.onload = () =>
			finish(
				image.naturalWidth && image.naturalHeight
					? { width: image.naturalWidth, height: image.naturalHeight }
					: null,
			);
		image.onerror = () => finish(null);
		image.src = url;
	});
}

async function uploadToYandex(file) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 20000);
	try {
		const response = await fetch(YANDEX_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": mimeFromName(file) },
			body: file,
			signal: controller.signal,
			mode: "cors",
			credentials: "omit",
			cache: "no-store",
		});
		if (!response.ok) throw new Error(`Yandex HTTP ${response.status}`);
		const payload = await response.json();
		const url = payload?.sizes?.orig?.path || payload?.url;
		if (!url || !/^https?:\/\//i.test(url)) {
			throw new Error("Yandex returned no image URL");
		}
		return url;
	} finally {
		clearTimeout(timer);
	}
}

async function uploadToCatbox(file) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 30000);
	try {
		const form = new FormData();
		form.append("reqtype", "fileupload");
		form.append("fileToUpload", file, file.name);
		const response = await fetch(CATBOX_ENDPOINT, {
			method: "POST",
			body: form,
			signal: controller.signal,
			mode: "cors",
			credentials: "omit",
			cache: "no-store",
		});
		if (!response.ok) throw new Error(`Catbox HTTP ${response.status}`);
		const text = (await response.text()).trim();
		if (!/^https?:\/\//i.test(text)) {
			throw new Error(text || "Catbox returned no URL");
		}
		return text;
	} finally {
		clearTimeout(timer);
	}
}

async function readClipboardSource() {
	const clipboard = navigator.clipboard;
	if (clipboard?.read) {
		try {
			const items = await clipboard.read();
			for (const item of items) {
				const type = item.types.find((format) => format.startsWith("image/"));
				if (!type) continue;
				const blob = await item.getType(type);
				const extension = Object.keys(MIME).find((key) => MIME[key] === type);
				const name = extension
					? "clipboard-image." + extension
					: "clipboard-image";
				return new File([blob], name, { type });
			}
			const text = items.find((item) => item.types.includes("text/plain"));
			if (!text) return "";
			const blob = await text.getType("text/plain");
			return await blob.text();
		} catch {
			// Some browsers allow reading text when reading other formats fails.
		}
	}
	return clipboard.readText();
}

function isImageFile(file) {
	return file.type?.startsWith("image/") || IMAGE_EXT.test(file.name);
}

function mimeFromName(file) {
	if (file.type?.startsWith("image/")) return file.type;
	const extension = file.name.split(".").pop()?.toLowerCase() || "";
	return MIME[extension] || "image/jpeg";
}

function cleanUrl(value) {
	const trimmed = String(value ?? "")
		.trim()
		.replace(/^["']+|["']+$/g, "");
	if (!trimmed) return null;
	try {
		const url = new URL(trimmed);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		return url.href;
	} catch {
		return null;
	}
}

function currentUrl() {
	return cleanUrl(els.imageUrl.value);
}

function labelForUrl(value) {
	try {
		const url = new URL(value);
		const segment = decodeURIComponent(
			url.pathname.split("/").filter(Boolean).pop() || "",
		);
		const label = segment?.includes(".") ? segment : url.hostname;
		return label.slice(0, 120);
	} catch {
		return value.slice(0, 120);
	}
}

function hostOf(value) {
	try {
		return new URL(value).hostname;
	} catch {
		return "";
	}
}

historyEnabled = isHistoryEnabled();
bindEvents();
sync();
initLanguagePicker(onLanguageChange);
if (historyEnabled) {
	loadValidHistory().then((items) => {
		historyItems = items;
		renderHistory();
	});
}
