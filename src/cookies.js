const YEAR = 60 * 60 * 24 * 365;

function cookiePath() {
	const path = new URL(".", location.href).pathname;
	return path.endsWith("/") ? path : `${path}/`;
}

export function readCookie(name) {
	const prefix = `${name}=`;
	const entry = document.cookie
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(prefix));
	if (!entry) return undefined;
	try {
		return decodeURIComponent(entry.slice(prefix.length));
	} catch {
		return undefined;
	}
}

export function writeCookie(name, value, maxAge = YEAR) {
	const secure = location.protocol === "https:" ? "; Secure" : "";
	document.cookie = `${name}=${encodeURIComponent(value)}; Path=${cookiePath()}; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

export function deleteCookie(name) {
	writeCookie(name, "", 0);
}
