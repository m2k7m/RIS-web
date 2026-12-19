import ar from "../i18n/ar.js";
import en from "../i18n/en.js";
import { readCookie, writeCookie } from "./cookies.js";

const COOKIE = "ris_language";
const languages = new Map([
	[en.code, en],
	[ar.code, ar],
]);
const placeholder = /\{(\w+)\}/g;
const translatedAttributes = ["aria-label", "title", "placeholder"];
let language = en;
let plurals = new Intl.PluralRules(en.code);
let numbers = new Intl.NumberFormat(en.code, { useGrouping: false });

function preferredLanguage() {
	const saved = readCookie(COOKIE);
	if (saved && languages.has(saved)) return languages.get(saved);

	const preferences = navigator.languages?.length
		? navigator.languages
		: [navigator.language];
	for (const preference of preferences) {
		const parts = preference.toLowerCase().split("-");
		while (parts.length) {
			const supported = languages.get(parts.join("-"));
			if (supported) return supported;
			parts.pop();
		}
	}
	return en;
}

function saveLanguage() {
	writeCookie(COOKIE, language.code);
}

function messagePattern(key, count = 0) {
	const translated = language.messages[key];
	const fallback = en.messages[key];
	if (typeof translated === "string") return translated;
	if (translated && typeof translated === "object") {
		return (
			translated[plurals.select(count)] ??
			translated.other ??
			(typeof fallback === "string" ? fallback : fallback?.other) ??
			key
		);
	}
	if (typeof fallback === "string") return fallback;
	if (fallback && typeof fallback === "object") {
		return fallback[plurals.select(count)] ?? fallback.other ?? key;
	}
	return key;
}

export function t(key, values = {}) {
	return messagePattern(key, values.count).replace(
		placeholder,
		(token, name) => {
			const value = values[name];
			return typeof value === "number"
				? numbers.format(value)
				: (value ?? token);
		},
	);
}

export function isolate(text) {
	return `\u2068${text}\u2069`;
}

export function translate(root) {
	for (const element of root.querySelectorAll("[data-i18n]")) {
		const slots = new Map(
			Array.from(element.children)
				.filter((child) => child.hasAttribute("data-i18n-slot"))
				.map((child) => [child.dataset.i18nSlot, child]),
		);
		const pattern = messagePattern(element.dataset.i18n);
		if (slots.size) {
			const parts = pattern.split(placeholder);
			element.replaceChildren(
				...parts.map((part, index) =>
					index % 2 ? (slots.get(part) ?? `{${part}}`) : part,
				),
			);
		} else if (element.textContent !== pattern) {
			element.textContent = pattern;
		}
	}
	for (const attribute of translatedAttributes) {
		const marker = `data-i18n-${attribute}`;
		for (const element of root.querySelectorAll(`[${marker}]`)) {
			element.setAttribute(attribute, t(element.getAttribute(marker)));
		}
	}
}

function setFlag(image, choice) {
	image.src = choice.flag;
	image.alt = "";
	image.hidden = false;
}

export function initLanguagePicker(onChange) {
	const picker = document.querySelector(".language-picker");
	const toggle = document.getElementById("language-toggle");
	const panel = document.getElementById("language-options");
	const list = document.getElementById("language-list");
	const current = document.getElementById("current-language");
	const options = new Map();

	function setOpen(open) {
		panel.hidden = !open;
		toggle.setAttribute("aria-expanded", String(open));
	}

	function apply(choice, remember = false) {
		language = choice;
		plurals = new Intl.PluralRules(choice.code);
		numbers = new Intl.NumberFormat(choice.code, { useGrouping: false });
		const root = document.documentElement;
		root.lang = choice.code;
		root.dir = choice.direction;
		current.textContent = choice.name;
		current.lang = choice.code;
		current.dir = choice.direction;
		toggle.setAttribute(
			"aria-label",
			`${t("language.choose")}: ${choice.name}`,
		);
		setFlag(toggle.querySelector("img"), choice);
		for (const [option, button] of options) {
			if (option === choice) button.setAttribute("aria-current", "true");
			else button.removeAttribute("aria-current");
		}
		if (remember) saveLanguage();
		document.title = t("meta.title");
		translate(document);
		onChange();
	}

	for (const choice of [en, ar]) {
		const item = document.createElement("li");
		const button = document.createElement("button");
		const flag = document.createElement("img");
		const name = document.createElement("span");
		button.type = "button";
		button.className = "language-option";
		button.lang = choice.code;
		flag.className = "language-flag";
		flag.alt = "";
		setFlag(flag, choice);
		name.textContent = choice.name;
		name.dir = choice.direction;
		button.append(flag, name);
		item.append(button);
		list.append(item);
		options.set(choice, button);
		button.addEventListener("click", () => {
			apply(choice, true);
			setOpen(false);
			toggle.focus();
		});
	}

	toggle.addEventListener("click", () => setOpen(panel.hidden));
	picker.addEventListener("keydown", (event) => {
		if (event.key !== "Escape" || panel.hidden) return;
		setOpen(false);
		toggle.focus();
	});
	picker.addEventListener("focusout", (event) => {
		if (!picker.contains(event.relatedTarget)) setOpen(false);
	});
	document.addEventListener("click", (event) => {
		if (!picker.contains(event.target)) setOpen(false);
	});

	const saved = readCookie(COOKIE);
	apply(preferredLanguage(), !saved || !languages.has(saved));
	toggle.disabled = false;
}
