export const ENGINES = [
	{
		id: "google",
		name: "Google Lens",
		host: "lens.google.com",
		icon: "./ICONS/SVGs/Google.svg",
		build: (url) => `https://lens.google.com/uploadbyurl?url=${url}`,
	},
	{
		id: "yandex",
		name: "Yandex",
		host: "yandex.com",
		icon: "./ICONS/SVGs/Yandex.svg",
		build: (url) => `https://yandex.com/images/search?rpt=imageview&url=${url}`,
	},
	{
		id: "bing",
		name: "Bing",
		host: "bing.com",
		icon: "./ICONS/SVGs/Bing.svg",
		build: (url) =>
			`https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${url}`,
	},
	{
		id: "tineye",
		name: "TinEye",
		host: "tineye.com",
		icon: "./ICONS/SVGs/Tineye.svg",
		build: (url) => `https://www.tineye.com/search?url=${url}`,
	},
	{
		id: "imgops",
		name: "ImgOps",
		host: "imgops.com",
		icon: "./ICONS/imgops.avif",
		build: (url) => `https://imgops.com/start?url=${url}`,
	},
];

function quote(value) {
	return encodeURIComponent(value).replace(
		/[!'()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);
}

export function buildEngineLinks(imageUrl) {
	const encoded = quote(imageUrl);
	return ENGINES.map(({ build, ...engine }) => ({
		...engine,
		href: build(encoded),
	}));
}
