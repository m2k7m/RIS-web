import { deleteCookie, readCookie, writeCookie } from "./cookies.js";

const COOKIE = "ris_history";
const ENABLED = "ris_history_enabled";
const LIMIT = 4;
const MAX_COOKIE_BYTES = 3800;
const NAME_LIMIT = 120;

export function isHttpUrl(value) {
	try {
		const url = new URL(value);
		return url.protocol === "http:" || url.protocol === "https:";
	} catch {
		return false;
	}
}

function fallbackName(url) {
	try {
		return new URL(url).hostname || url;
	} catch {
		return url;
	}
}

function writeHistory(items) {
	const list = items.slice(0, LIMIT);
	if (!list.length) {
		deleteCookie(COOKIE);
		return true;
	}
	const size = (value) => encodeURIComponent(JSON.stringify(value)).length;
	if (size([list[0]]) > MAX_COOKIE_BYTES) return false;
	while (list.length > 1 && size(list) > MAX_COOKIE_BYTES) list.pop();
	writeCookie(COOKIE, JSON.stringify(list));
	return true;
}

export function readHistory() {
	const raw = readCookie(COOKIE);
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter(
				(item) =>
					item &&
					typeof item === "object" &&
					typeof item.u === "string" &&
					isHttpUrl(item.u),
			)
			.slice(0, LIMIT)
			.map((item) => ({
				u: item.u,
				n:
					typeof item.n === "string" && item.n
						? item.n.slice(0, NAME_LIMIT)
						: fallbackName(item.u).slice(0, NAME_LIMIT),
				t: Number.isFinite(item.t) ? item.t : Date.now(),
			}));
	} catch {
		return [];
	}
}

export function isHistoryEnabled() {
	return readCookie(ENABLED) !== "0";
}

export function setHistoryEnabled(enabled) {
	writeCookie(ENABLED, enabled ? "1" : "0");
}

export function validateImage(url, timeout = 8000) {
	if (!isHttpUrl(url)) return Promise.resolve(false);
	return new Promise((resolve) => {
		const image = new Image();
		let settled = false;
		let timer;
		const finish = (ok) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			image.onload = null;
			image.onerror = null;
			resolve(ok);
		};
		timer = setTimeout(() => finish(false), timeout);
		image.referrerPolicy = "no-referrer";
		image.onload = () =>
			finish(image.naturalWidth > 0 && image.naturalHeight > 0);
		image.onerror = () => finish(false);
		image.src = url;
	});
}

export async function loadValidHistory() {
	const items = readHistory();
	if (!items.length) return [];
	const checked = await Promise.all(
		items.map(async (item) => ({ item, ok: await validateImage(item.u) })),
	);
	const valid = checked.filter(({ ok }) => ok).map(({ item }) => item);
	if (valid.length !== items.length) writeHistory(valid);
	return valid;
}

export async function addHistory({ u, n }) {
	if (!isHistoryEnabled() || !isHttpUrl(u)) return false;
	const valid = await validateImage(u);
	if (!valid) return false;
	if (!isHistoryEnabled()) return false;
	const items = readHistory().filter((item) => item.u !== u);
	items.unshift({
		u,
		n: (n || fallbackName(u)).slice(0, NAME_LIMIT),
		t: Date.now(),
	});
	return writeHistory(items);
}

export function removeHistory(url) {
	writeHistory(readHistory().filter((item) => item.u !== url));
}

export function clearHistory() {
	deleteCookie(COOKIE);
}
