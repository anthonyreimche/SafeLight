function Q(e) {
	return !e || e < 4 ? 1 : Math.min(8, e - 2);
}
function $(e, t, n = .75) {
	return t > 0 && t < e && t > e * n ? t : e;
}
var n = (e) => e.every((e) => e !== null), r = (e) => typeof e == "number" && Number.isFinite(e) ? e : 0, i = (e) => typeof e == "object" && e ? e : {};
async function a(e, t, n, a, o, s) {
	let c = o.cropBottom - o.cropTop;
	await e.open(new Uint8Array(t.slice(0)), {
		...n,
		userFlip: 0,
		adjustMaximumThr: 0,
		...s === void 0 ? {} : { userSat: s },
		cropbox: [
			0,
			o.cropTop,
			a,
			c
		]
	});
	let l = i(await e.imageData()), u = l.data;
	if (!(u instanceof Uint16Array) || r(l.width) !== a || r(l.height) !== c) return null;
	let d = u.length / (a * c);
	if (d !== 3 && d !== 4) return null;
	let f = i(i(await e.metadata()).color_data);
	return {
		data: u,
		stride: d,
		maximum: r(f.maximum),
		dataMaximum: r(f.data_maximum)
	};
}
async function o(e, t, n, a) {
	if (await e.open(new Uint8Array(t.slice(0)), {
		...n,
		userFlip: 0,
		halfSize: !0,
		adjustMaximumThr: 0
	}), !await e.imageData()) return;
	let o = i(i(await e.metadata()).color_data), s = r(o.maximum), c = $(s, r(o.data_maximum), a);
	return c === s ? void 0 : c;
}
function s(e, t, n, r) {
	let i = e[0].stride;
	if (e.some((e) => e.stride !== i)) return null;
	let a = n * i, o = new Uint16Array(a * r);
	return t.forEach((t, n) => {
		let r = (t.keepStart - t.cropTop) * a;
		o.set(e[n].data.subarray(r, r + (t.keepEnd - t.keepStart) * a), t.keepStart * a);
	}), {
		pixels: o,
		width: n,
		height: r,
		bands: t.length
	};
}
async function c(e, t, r, i, c, l) {
	let u = function(e, t) {
		let n = Math.max(1, Math.min(t, Math.floor(e / 256))), r = Math.ceil(e / n / 6) * 6, i = [];
		for (let t = 0; t < e; t += r) {
			let n = Math.min(e, t + r);
			i.push({
				keepStart: t,
				keepEnd: n,
				cropTop: Math.max(0, Math.floor((t - 48) / 6) * 6),
				cropBottom: Math.min(e, n + 48)
			});
		}
		return i.every((e) => e.cropBottom - e.cropTop >= 512) ? i : function(e) {
			let t = [];
			for (let n = 0; n === 0 || e - n >= 512; n += 1488) {
				let r = n + 1488, i = e - r < 512;
				t.push({
					keepStart: n === 0 ? 0 : n + 48,
					keepEnd: i ? e : r + 48,
					cropTop: n,
					cropBottom: i ? e : Math.min(e, r + 3 + 512 + 48)
				});
			}
			return t;
		}(e);
	}(r.height, i);
	if (u.length < 2) return null;
	let d = [], f, p = new Promise((e, t) => {
		f = setTimeout(() => t(/* @__PURE__ */ Error(`the bands took over ${Math.round(l / 1e3)} s`)), l);
	});
	p.catch(() => {});
	let m = (n) => Promise.race([Promise.all(u.map((i, o) => a(d[o], e, t, r.width, i, n))), p]);
	try {
		for (let e of u) d.push(c());
		let i = typeof t.adjustMaximumThr == "number" ? t.adjustMaximumThr : .75, a = u.length < 4 ? await Promise.race([o(d[0], e, t, i), p]) : void 0, l = await m(a);
		if (!n(l)) return null;
		let f = l[0].maximum;
		if (f <= 0 || l.some((e) => e.maximum !== f)) return null;
		let h = $(f, Math.max(...l.map((e) => e.dataMaximum)), i);
		return a === void 0 && h !== f && (l = await m(h), !n(l)) ? null : s(l, u, r.width, r.height);
	} catch (e) {
		return console.warn("[libraw] band decode failed", e), null;
	} finally {
		clearTimeout(f);
		for (let e of d) e.terminate();
	}
}
// src/colour.ts
var l = {
	power: .45,
	toeSlope: 4.5
}, u = function(e) {
	let [t, n, r, i, a, o, s, c, l] = e, u = a * l - o * c, d = o * s - i * l, f = i * c - a * s, p = 1 / (t * u + n * d + r * f);
	return [
		u * p,
		(r * c - n * l) * p,
		(n * o - r * a) * p,
		d * p,
		(t * l - r * s) * p,
		(r * i - t * o) * p,
		f * p,
		(n * s - t * c) * p,
		(t * a - n * i) * p
	];
}([
	.43968015,
	.38295299,
	.17736686,
	.08978964,
	.81343316,
	.09677734,
	.01754827,
	.11156156,
	.87089017
]), 
// src/details.ts
d = (e) => typeof e == "number" && Number.isFinite(e) ? e : 0, f = (e) => typeof e == "object" && e ? e : {};
function p(e) {
	let t = d(e.width), n = d(e.height);
	return t > 0 && n > 0 ? {
		width: t,
		height: n
	} : void 0;
}
function m(e) {
	let t = f(e.color_data).cam_mul;
	if (!Array.isArray(t)) return {};
	let [n, r, i] = t;
	return d(n) > 0 && d(r) > 0 && d(i) > 0 ? { asShotMultipliers: [
		d(n),
		d(r),
		d(i)
	] } : {};
}
function h(e) {
	let t = function(e) {
		let { cam_mul: t, pre_mul: n } = f(e.color_data), r = (e) => Array.isArray(e) ? e.map(d).filter((e) => e > 0) : [], i = Array.isArray(t) && d(t[0]) > 0 && d(t[2]) > 0 ? r(t) : r(n);
		return i.length >= 2 ? i : void 0;
	}(e);
	return t ? Math.max(...t) / Math.min(...t) : 1;
}
function g(e) {
	let t = f(e.fuji), n = d(f(e.metadata_common).ExposureCalibrationShift) || d(t.ExpoMidPointShift);
	if (n) return n;
	let r = d(t.DevelopmentDynamicRange), i = r === 200 || r === 400 ? r : d(t.AutoDynamicRange);
	return i === 200 || i === 400 ? -Math.log2(i / 100) : 0;
}
// src/raf.ts
var _ = "FUJIFILMCCD-RAW", v = 28, y = 32, b = (e) => String.fromCharCode(...e), x = (e) => e.byteLength >= 15 && b(new Uint8Array(e, 0, 15)) === _, S = /^(?:FINEPIX\s+)?(?:X-PRO\d|X-E\d|X-T(?!100\b|200\b)\d+|X-H\d+S?|X-S\d+|X100(?:S|T|F|V|VI)|X70|XQ[12]|X-M[15]|X[23]0)\b/i, 
// src/decode.ts
C = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, w = 65536, T = 1048576, E = (e) => 6e4 + e / 25e6 * 2e4, D = ({ width: e, height: t }) => Math.min(3e5, 6e4 + 2e3 * (e * t / 1e6)), O = 195e7, k = 16, A = 6, j = ({ width: e, height: t }, n, r) => e * t * (r ? A : k) + n, M = class extends Error {}, N = 5e3;
function P(e, t, n, r) {
	let i = Date.now(), a = n, o = !1, s = () => {}, c = new Promise((e, t) => {
		s = () => t(new M(`no answer within ${Math.round(a / 1e3)} s`));
	});
	c.catch(() => {});
	let l = setTimeout(s, a);
	return r.extendTime(a + N), {
		call: (e) => Promise.race([e, c]).catch((e) => {
			throw o = !0, e;
		}),
		extendTo(e) {
			e <= a || (a = e, r.extendTime(a + N), clearTimeout(l), l = setTimeout(s, Math.max(0, i + a - Date.now())));
		},
		elapsed: () => Date.now() - i,
		done(n) {
			clearTimeout(l), o ? e.discard(t) : e.release(t, n);
		}
	};
}
function F(e) {
	try {
		return e.acquire();
	} catch (e) {
		throw new C(`its worker didn't start: ${I(e)}`, {
			transient: !0,
			...L(e) ? { outOfMemory: !0 } : {}
		});
	}
}
var I = (e) => e instanceof Error ? e.message : String(e), L = (e) => /allocation failed|out of memory|could not be allocated|unable to deserialize cloned data/i.test(I(e)), R = (e) => e instanceof RangeError || /\bOOM\b|bad_alloc|enlarge memory|Aborted\(/i.test(I(e)), z = !1, B = {
	1: 0,
	3: 180,
	6: 90,
	8: 270
};
async function V(e, t, n, r, { cores: i, start: a }) {
	let o = B[r ?? 1], s = Q(i());
	if (z || s < 2 || o === void 0) return null;
	z = !0;
	try {
		let r = o % 180 == 0 ? n : {
			width: n.height,
			height: n.width
		}, i = await c(e, t, r, s, a, D(n));
		return !i || i.width !== r.width || i.height !== r.height ? null : {
			banded: i,
			turn: o
		};
	} finally {
		z = !1;
	}
}
function ee(e, t) {
	let n = typeof e == "object" && e ? e : {}, r = n.data !== void 0 && (d(n.width) > 0 || d(n.height) > 0), i = r ? n.data : e, a = p(t), o = r ? d(n.width) : a?.width ?? d(t.raw_width), s = r ? d(n.height) : a?.height ?? d(t.raw_height);
	if (!(i instanceof Uint8Array || i instanceof Uint16Array) || o < 2 || s < 2) throw new C("the image came without its size");
	for (let e of [
		4,
		3,
		1
	]) if (i.length >= o * s * e) return {
		data: i,
		width: o,
		height: s,
		channels: e,
		uncertain: !1
	};
	let c = d(t.raw_width) / d(t.raw_height);
	if (c > 0 && Number.isFinite(c)) for (let e of [
		4,
		3,
		1
	]) {
		let t = i.length / e, n = Math.round(Math.sqrt(t * c)), r = Math.floor(t / n);
		if (n > 2 && r > 2 && t - n * r < n) return {
			data: i,
			width: n,
			height: r,
			channels: e,
			uncertain: !0
		};
	}
	throw new C(`${i.length} samples don't make ${o}×${s}`);
}
async function te(e, t) {
	let { pool: n } = t, r = await e.read(), i = r.byteLength;
	if (i < w) throw new C(`the file is too small (${i} bytes)`);
	let a = function(e, t) {
		return {
			outputBps: 16,
			useCameraWb: !0,
			outputColor: 6,
			noAutoBright: !0,
			userQual: t && x(e) ? 2 : 3,
			highlight: 2,
			noAutoScale: !1,
			halfSize: !1
		};
	}(r, t.fujifilmFaster()), o = !e.background && Q(t.cores()) > 1 && function(e) {
		if (e.byteLength < 60 || !x(e)) return !1;
		let t = new Uint8Array(e, v, y), n = t.indexOf(0);
		return S.test(b(n === -1 ? t : t.subarray(0, n)).trim());
	}(r), s = F(n), c = P(n, s, E(i), e), f, _ = !1, T = !1;
	try {
		await c.call(s.open(new Uint8Array(o ? r.slice(0) : r), a));
		let n = await c.call(s.metadata()) ?? {};
		(f = p(n)) && c.extendTo(D(f));
		let v = !!f && j(f, i, !1) > O, y = !e.fullSize && !!f && !!e.targetEdge && Math.floor(Math.max(f.width, f.height) / 2) >= e.targetEdge;
		if (v || y) {
			let t = await e.read().catch((e) => {
				if (v) throw new C(`the file couldn't be read again: ${I(e)}`, { transient: !0 });
				return null;
			});
			t && (_ = !0, await c.call(s.open(new Uint8Array(t), {
				...a,
				halfSize: _
			})));
		}
		let b = o && !_ && f ? await V(r, a, f, e.orientation, t) : null;
		o && !b && f && c.extendTo(c.elapsed() + D(f)), T = !!b;
		let x = b ? {
			data: b.banded.pixels,
			width: b.banded.width,
			height: b.banded.height
		} : await c.call(s.imageData());
		if (!x) throw new C("LibRaw gave no image");
		let { data: S, width: w, height: E, channels: k, uncertain: A } = ee(x, n), M = h(n), N = g(n), P = _ && !!f && 2 * w <= f.width + 2;
		return console.log(`[libraw] ${w}×${E}, ${S instanceof Uint16Array ? 16 : 8}-bit, ×${M.toFixed(2)} white point` + (N ? `, ${(-N).toFixed(2)} EV exposure bias` : "") + (P ? ", half size" : "") + (b ? `, ${b.banded.bands} bands` : "") + ` in ${(c.elapsed() / 1e3).toFixed(1)} s`), {
			kind: "samples",
			width: w,
			height: E,
			data: S,
			channels: k,
			curve: l,
			matrix: u,
			gain: M * 2 ** -N,
			oriented: !0,
			...b?.turn ? { turn: b.turn } : {},
			checkColour: !(d(n.is_foveon) > 0),
			...A ? { uncertain: A } : {},
			...m(n),
			...N ? { rawExposureBias: N } : {},
			...P && f ? {
				sourceWidth: f.width,
				sourceHeight: f.height
			} : {},
			...P && v ? { sizeLimited: !0 } : {}
		};
	} catch (e) {
		throw ne(e, f, _ && !!f && j(f, i, !1) > O);
	} finally {
		c.done(T ? i : f && j(f, i, _));
	}
}
function ne(e, t, n) {
	return e instanceof C ? e : e instanceof M ? new C(e.message, { timedOut: !0 }) : L(e) ? new C(I(e), { outOfMemory: !0 }) : n && t && R(e) ? new C(`too large to decode (${t.width}×${t.height}): ${I(e)}`, { tooLarge: !0 }) : new C(I(e), { transient: !0 });
}
async function re(e, { pool: t }) {
	let n = await e.read();
	if (n.byteLength < T) return null;
	let r = F(t), i = P(t, r, E(n.byteLength), e);
	try {
		await i.call(r.open(new Uint8Array(n), { useCameraWb: !0 }));
		let e = await i.call(r.metadata());
		if (!e) return null;
		let t = g(e);
		return {
			...p(e),
			...m(e),
			...t ? { rawExposureBias: t } : {}
		};
	} finally {
		i.done();
	}
}
// src/libraw.ts
var ie = (e) => typeof e == "object" && e ? e : void 0, ae = 64e7, H = 3e4, 
// src/version.ts
U = "0.22.1", W = `libraw-${U}`, G = `${U}+4`, 
// src/index.ts
K = "libraw", q = /* @__PURE__ */ ".nef,.cr2,.cr3,.arw,.arq,.dng,.orf,.raf,.pef,.srw,.rw2,.iiq,.3fr,.nrw,.kdc,.mos,.mrw,.erf,.sr2,.x3f,.srf,.dcr,.rwl,.fff,.gpr,.mef,.crw,.raw,.mdc".split(","), J = "fujifilmRawDecode", Y = [{
	key: J,
	label: "Fujifilm RAW decoding",
	type: "select",
	default: "best",
	options: [{
		value: "best",
		label: "Best"
	}, {
		value: "faster",
		label: "Faster"
	}],
	hint: "How Fujifilm RAW files are decoded. Best gives X-Trans photos their finest detail. Faster opens and exports them in about half the time, with a small loss of fine detail that is rarely visible. Applies to photos decoded from now on; a photo already in the develop cache keeps its decode."
}];
function X(e) {
	return {
		id: K,
		label: `LibRaw ${U}`,
		version: G,
		extensions: q,
		concurrency: 3,
		runsToEnd: !0,
		decode: (t, n) => te(n, e),
		readInfo: (t, n) => re(n, e),
		warm: () => e.pool.warm()
	};
}
var Z = null;
function e(e) {
	let t = () => function(e) {
		let t = new Worker(e, { type: "module" }), n = null;
		t.onmessage = ({ data: e }) => {
			let t = n;
			n = null, e?.error ? t?.reject(Error(e.error)) : t?.resolve(e?.out);
		}, t.onerror = (e) => {
			let t = n;
			n = null, t?.reject(Error(e.message || "LibRaw's worker failed"));
		};
		let r = (e, r, i = []) => new Promise((a, o) => {
			n = {
				resolve: a,
				reject: o
			}, t.postMessage({
				fn: e,
				args: r
			}, i);
		});
		return {
			open: async (e, t) => {
				await r("open", [e, t], [e.buffer]);
			},
			metadata: async () => ie(await r("metadata", [!0])),
			imageData: () => r("imageData", []),
			terminate: () => t.terminate()
		};
	}(e.assetUrl(`dist/${W}/worker.js`)), n = function(e) {
		let t = /* @__PURE__ */ new Set(), n = [], r = /* @__PURE__ */ new Set(), i, a = !1, o = () => {
			let n = e();
			return t.add(n), n;
		}, s = (e) => {
			t.delete(e), r.delete(e), e.terminate();
		}, c = () => {
			if (i = void 0, n.length === t.size) for (let e of [...r]) {
				n.splice(n.indexOf(e), 1);
				try {
					n.push(o());
				} catch (e) {
					console.warn("[libraw] an instance couldn't be replaced", e);
				}
				s(e);
			}
		};
		return {
			warm() {
				try {
					for (; t.size < 3;) n.push(o());
				} catch (e) {
					console.warn("[libraw] an instance couldn't be started", e);
				}
			},
			acquire() {
				return clearTimeout(i), i = void 0, n.pop() ?? o();
			},
			release(e, o = 0) {
				!a && t.has(e) && (o > ae && r.add(e), n.push(e), r.size > 0 && n.length === t.size && (i ??= setTimeout(c, H)));
			},
			discard: s,
			dispose() {
				a = !0, clearTimeout(i);
				for (let e of [...t]) s(e);
				n.length = 0;
			}
		};
	}(t);
	Z = () => n.dispose(), e.registerSettings({
		title: "LibRaw Decoder",
		fields: Y,
		keywords: [
			"RAW",
			"decoder",
			"Fujifilm",
			"X-Trans",
			"LibRaw"
		]
	}), e.library.registerDecoder(X({
		pool: n,
		start: t,
		fujifilmFaster: () => e.settings.get(J, "best") === "faster",
		cores: () => globalThis.navigator?.hardwareConcurrency
	}));
}
function t() {
	Z?.(), Z = null;
}
export { K as DECODER_ID, q as EXTENSIONS, J as FUJIFILM_SETTING, e as activate, t as deactivate, X as libRawDecoder };

//# sourceMappingURL=index.js.map