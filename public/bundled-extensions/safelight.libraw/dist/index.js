function $(e) {
	return !e || e < 4 ? 1 : Math.min(8, e - 2);
}
function ie(e, t, n = .75) {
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
function o(e, t, n, r) {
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
async function s(e, t, r, i, s, c) {
	let l = function(e, t) {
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
		return i;
	}(r.height, i);
	if (l.length < 2) return null;
	let u = [], d, f = new Promise((e, t) => {
		d = setTimeout(() => t(/* @__PURE__ */ Error(`the bands took over ${Math.round(c / 1e3)} s`)), c);
	});
	f.catch(() => {});
	let p = (n) => Promise.race([Promise.all(l.map((i, o) => a(u[o], e, t, r.width, i, n))), f]);
	try {
		for (let e of l) u.push(s());
		let e = await p();
		if (!n(e)) return null;
		let i = e[0].maximum;
		if (i <= 0 || e.some((e) => e.maximum !== i)) return null;
		let a = typeof t.adjustMaximumThr == "number" ? t.adjustMaximumThr : .75, c = ie(i, Math.max(...e.map((e) => e.dataMaximum)), a);
		return c !== i && (e = await p(c), !n(e)) ? null : o(e, l, r.width, r.height);
	} catch (e) {
		return console.warn("[libraw] band decode failed", e), null;
	} finally {
		clearTimeout(d);
		for (let e of u) e.terminate();
	}
}
// src/colour.ts
var c = {
	power: .45,
	toeSlope: 4.5
}, l = function(e) {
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
u = (e) => typeof e == "number" && Number.isFinite(e) ? e : 0, d = (e) => typeof e == "object" && e ? e : {};
function f(e) {
	let t = u(e.width), n = u(e.height);
	return t > 0 && n > 0 ? {
		width: t,
		height: n
	} : void 0;
}
function p(e) {
	let t = d(e.color_data).cam_mul;
	if (!Array.isArray(t)) return {};
	let [n, r, i] = t;
	return u(n) > 0 && u(r) > 0 && u(i) > 0 ? { asShotMultipliers: [
		u(n),
		u(r),
		u(i)
	] } : {};
}
function m(e) {
	let t = function(e) {
		let { cam_mul: t, pre_mul: n } = d(e.color_data), r = (e) => Array.isArray(e) ? e.map(u).filter((e) => e > 0) : [], i = Array.isArray(t) && u(t[0]) > 0 && u(t[2]) > 0 ? r(t) : r(n);
		return i.length >= 2 ? i : void 0;
	}(e);
	return t ? Math.max(...t) / Math.min(...t) : 1;
}
function h(e) {
	let t = d(e.fuji), n = u(d(e.metadata_common).ExposureCalibrationShift) || u(t.ExpoMidPointShift);
	if (n) return n;
	let r = u(t.DevelopmentDynamicRange), i = r === 200 || r === 400 ? r : u(t.AutoDynamicRange);
	return i === 200 || i === 400 ? -Math.log2(i / 100) : 0;
}
// src/raf.ts
var g = "FUJIFILMCCD-RAW", _ = 28, v = 32, y = (e) => String.fromCharCode(...e), b = (e) => e.byteLength >= 15 && y(new Uint8Array(e, 0, 15)) === g, x = /^(?:FINEPIX\s+)?(?:X-PRO\d|X-E\d|X-T(?!100\b|200\b)\d+|X-H\d+S?|X-S\d+|X100(?:S|T|F|V|VI)|X70|XQ[12]|X-M[15]|X[23]0)\b/i, 
// src/decode.ts
S = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, C = 65536, w = 1048576, T = (e) => 6e4 + e / 25e6 * 2e4, E = ({ width: e, height: t }) => Math.min(3e5, 6e4 + 2e3 * (e * t / 1e6)), D = 195e7, O = 16, k = 6, A = ({ width: e, height: t }, n, r) => e * t * (r ? k : O) + n, j = class extends Error {}, M = 5e3;
function N(e, t, n, r) {
	let i = Date.now(), a = n, o = !1, s = () => {}, c = new Promise((e, t) => {
		s = () => t(new j(`no answer within ${Math.round(a / 1e3)} s`));
	});
	c.catch(() => {});
	let l = setTimeout(s, a);
	return r.extendTime(a + M), {
		call: (e) => Promise.race([e, c]).catch((e) => {
			throw o = !0, e;
		}),
		extendTo(e) {
			e <= a || (a = e, r.extendTime(a + M), clearTimeout(l), l = setTimeout(s, Math.max(0, i + a - Date.now())));
		},
		elapsed: () => Date.now() - i,
		done(n) {
			clearTimeout(l), o ? e.discard(t) : e.release(t, n);
		}
	};
}
function P(e) {
	try {
		return e.acquire();
	} catch (e) {
		throw new S(`its worker didn't start: ${F(e)}`, {
			transient: !0,
			...I(e) ? { outOfMemory: !0 } : {}
		});
	}
}
var F = (e) => e instanceof Error ? e.message : String(e), I = (e) => /allocation failed|out of memory|could not be allocated|unable to deserialize cloned data/i.test(F(e)), L = (e) => e instanceof RangeError || /\bOOM\b|bad_alloc|enlarge memory|Aborted\(/i.test(F(e)), R = !1, z = {
	1: 0,
	3: 180,
	6: 90,
	8: 270
};
async function B(e, t, n, r, { cores: i, start: a }) {
	let o = z[r ?? 1], c = $(i());
	if (R || c < 2 || o === void 0) return null;
	R = !0;
	try {
		let r = o % 180 == 0 ? n : {
			width: n.height,
			height: n.width
		}, i = await s(e, t, r, c, a, E(n));
		return !i || i.width !== r.width || i.height !== r.height ? null : {
			banded: i,
			turn: o
		};
	} finally {
		R = !1;
	}
}
function V(e, t) {
	let n = typeof e == "object" && e ? e : {}, r = n.data !== void 0 && (u(n.width) > 0 || u(n.height) > 0), i = r ? n.data : e, a = f(t), o = r ? u(n.width) : a?.width ?? u(t.raw_width), s = r ? u(n.height) : a?.height ?? u(t.raw_height);
	if (!(i instanceof Uint8Array || i instanceof Uint16Array) || o < 2 || s < 2) throw new S("the image came without its size");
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
	let c = u(t.raw_width) / u(t.raw_height);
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
	throw new S(`${i.length} samples don't make ${o}×${s}`);
}
async function H(e, t) {
	let { pool: n } = t, r = await e.read(), i = r.byteLength;
	if (i < C) throw new S(`the file is too small (${i} bytes)`);
	let a = function(e, t) {
		return {
			outputBps: 16,
			useCameraWb: !0,
			outputColor: 6,
			noAutoBright: !0,
			userQual: t && b(e) ? 2 : 3,
			highlight: 2,
			noAutoScale: !1,
			halfSize: !1
		};
	}(r, t.fujifilmFaster()), o = !e.background && $(t.cores()) > 1 && function(e) {
		if (e.byteLength < 60 || !b(e)) return !1;
		let t = new Uint8Array(e, _, v), n = t.indexOf(0);
		return x.test(y(n === -1 ? t : t.subarray(0, n)).trim());
	}(r), s = P(n), d = N(n, s, T(i), e), g, w = !1, O = !1;
	try {
		await d.call(s.open(new Uint8Array(o ? r.slice(0) : r), a));
		let n = await d.call(s.metadata()) ?? {};
		(g = f(n)) && d.extendTo(E(g));
		let _ = !!g && A(g, i, !1) > D, v = !e.fullSize && !!g && !!e.targetEdge && Math.floor(Math.max(g.width, g.height) / 2) >= e.targetEdge;
		if (_ || v) {
			let t = await e.read().catch((e) => {
				if (_) throw new S(`the file couldn't be read again: ${F(e)}`, { transient: !0 });
				return null;
			});
			t && (w = !0, await d.call(s.open(new Uint8Array(t), {
				...a,
				halfSize: w
			})));
		}
		let y = o && !w && g ? await B(r, a, g, e.orientation, t) : null;
		o && !y && g && d.extendTo(d.elapsed() + E(g)), O = !!y;
		let b = y ? {
			data: y.banded.pixels,
			width: y.banded.width,
			height: y.banded.height
		} : await d.call(s.imageData());
		if (!b) throw new S("LibRaw gave no image");
		let { data: x, width: C, height: T, channels: k, uncertain: j } = V(b, n), M = m(n), N = h(n), P = w && !!g && 2 * C <= g.width + 2;
		return console.log(`[libraw] ${C}×${T}, ${x instanceof Uint16Array ? 16 : 8}-bit, ×${M.toFixed(2)} white point` + (N ? `, ${(-N).toFixed(2)} EV exposure bias` : "") + (P ? ", half size" : "") + (y ? `, ${y.banded.bands} bands` : "") + ` in ${(d.elapsed() / 1e3).toFixed(1)} s`), {
			kind: "samples",
			width: C,
			height: T,
			data: x,
			channels: k,
			curve: c,
			matrix: l,
			gain: M * 2 ** -N,
			oriented: !0,
			...y?.turn ? { turn: y.turn } : {},
			checkColour: !(u(n.is_foveon) > 0),
			...j ? { uncertain: j } : {},
			...p(n),
			...N ? { rawExposureBias: N } : {},
			...P && g ? {
				sourceWidth: g.width,
				sourceHeight: g.height
			} : {},
			...P && _ ? { sizeLimited: !0 } : {}
		};
	} catch (e) {
		throw U(e, g, w && !!g && A(g, i, !1) > D);
	} finally {
		d.done(O ? i : g && A(g, i, w));
	}
}
function U(e, t, n) {
	return e instanceof S ? e : e instanceof j ? new S(e.message, { timedOut: !0 }) : I(e) ? new S(F(e), { outOfMemory: !0 }) : n && t && L(e) ? new S(`too large to decode (${t.width}×${t.height}): ${F(e)}`, { tooLarge: !0 }) : new S(F(e), { transient: !0 });
}
async function W(e, { pool: t }) {
	let n = await e.read();
	if (n.byteLength < w) return null;
	let r = P(t), i = N(t, r, T(n.byteLength), e);
	try {
		await i.call(r.open(new Uint8Array(n), { useCameraWb: !0 }));
		let e = await i.call(r.metadata());
		if (!e) return null;
		let t = h(e);
		return {
			...f(e),
			...p(e),
			...t ? { rawExposureBias: t } : {}
		};
	} finally {
		i.done();
	}
}
// src/libraw.ts
var G = (e) => typeof e == "object" && e ? e : void 0, K = 64e7, ee = 3e4, 
// src/version.ts
q = "0.22.1", te = `libraw-${q}`, ne = `${q}+4`, 
// src/index.ts
J = "libraw", Y = /* @__PURE__ */ ".nef,.cr2,.cr3,.arw,.arq,.dng,.orf,.raf,.pef,.srw,.rw2,.iiq,.3fr,.nrw,.kdc,.mos,.mrw,.erf,.sr2,.x3f,.srf,.dcr,.rwl,.fff,.gpr,.mef,.crw,.raw,.mdc".split(","), X = "fujifilmRawDecode", re = [{
	key: X,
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
function Z(e) {
	return {
		id: J,
		label: `LibRaw ${q}`,
		version: ne,
		extensions: Y,
		concurrency: 3,
		runsToEnd: !0,
		decode: (t, n) => H(n, e),
		readInfo: (t, n) => W(n, e),
		warm: () => e.pool.warm()
	};
}
var Q = null;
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
			metadata: async () => G(await r("metadata", [!0])),
			imageData: () => r("imageData", []),
			terminate: () => t.terminate()
		};
	}(e.assetUrl(`dist/${te}/worker.js`)), n = function(e) {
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
				!a && t.has(e) && (o > K && r.add(e), n.push(e), r.size > 0 && n.length === t.size && (i ??= setTimeout(c, ee)));
			},
			discard: s,
			dispose() {
				a = !0, clearTimeout(i);
				for (let e of [...t]) s(e);
				n.length = 0;
			}
		};
	}(t);
	Q = () => n.dispose(), e.registerSettings({
		title: "LibRaw Decoder",
		fields: re,
		keywords: [
			"RAW",
			"decoder",
			"Fujifilm",
			"X-Trans",
			"LibRaw"
		]
	}), e.library.registerDecoder(Z({
		pool: n,
		start: t,
		fujifilmFaster: () => e.settings.get(X, "best") === "faster",
		cores: () => globalThis.navigator?.hardwareConcurrency
	}));
}
function t() {
	Q?.(), Q = null;
}
export { J as DECODER_ID, Y as EXTENSIONS, X as FUJIFILM_SETTING, e as activate, t as deactivate, Z as libRawDecoder };

//# sourceMappingURL=index.js.map