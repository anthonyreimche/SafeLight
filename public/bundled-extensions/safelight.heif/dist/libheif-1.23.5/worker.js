import e from "./libheif-bundle.mjs";
var t = (e) => "code" in e && !("channels" in e);
function n({ data: e, width: t, height: n, stride: r, bits_per_pixel: i }) {
	let a = new Uint8Array(t * n * 6);
	for (let i = 0; i < n; i++) a.set(e.subarray(i * r, i * r + t * 6), i * t * 6);
	return {
		data: new Uint16Array(a.buffer),
		width: t,
		height: n,
		bitDepth: i >= 1 && i <= 16 ? i : 16
	};
}
function r(e, r) {
	let i = e.heif_context_alloc();
	try {
		let a = e.heif_context_read_from_memory(i, r);
		if (a.code.value !== 0) return {
			ok: !1,
			reason: a.message || "libheif could not read the file"
		};
		let o = e.heif_js_context_get_primary_image_handle(i);
		if (t(o)) return {
			ok: !1,
			reason: o.message || "the file has no primary image"
		};
		try {
			let r = e.heif_image_handle_get_width(o), i = e.heif_image_handle_get_height(o);
			if (r * i > 1e8) return {
				ok: !1,
				reason: `the image is too large to decode (${r} × ${i})`,
				tooLarge: !0
			};
			let a = e.heif_js_decode_image2(o, e.heif_colorspace.heif_colorspace_RGB, e.heif_chroma.heif_chroma_interleaved_RRGGBB_LE);
			if (t(a)) return {
				ok: !1,
				reason: a.message || "libheif could not decode the image"
			};
			try {
				let e = a.channels[0];
				return !e || e.width * e.height === 0 ? {
					ok: !1,
					reason: "libheif returned no pixels"
				} : {
					ok: !0,
					...n(e)
				};
			} finally {
				e.heif_image_release(a.image);
			}
		} finally {
			e.heif_image_handle_release(o);
		}
	} finally {
		e.heif_context_free(i);
	}
}
// src/worker.ts
var i = self, a;
i.onmessage = ({ data: t }) => {
	try {
		a ??= e();
		let n = r(a, new Uint8Array(t));
		i.postMessage(n, n.ok ? [n.data.buffer] : []);
	} catch (e) {
		let t = e instanceof Error ? e.message : String(e);
		i.postMessage({
			ok: !1,
			reason: t,
			trapped: e instanceof WebAssembly.RuntimeError
		}, []);
	}
};
