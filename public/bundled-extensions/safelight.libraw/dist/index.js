function P(e) {
	return !e || e < 4 ? 1 : Math.min(8, e - 2);
}
function F(e, t, n = .75) {
	return t > 0 && t < e && t > e * n ? t : e;
}
var I = (e) => e.every((e) => e !== null), $ = (e) => typeof e == "number" && Number.isFinite(e) ? e : 0, i = (e) => typeof e == "object" && e ? e : {};
async function a(e, t, n, r, a, o) {
	let s = a.cropBottom - a.cropTop;
	await e.open(new Uint8Array(t.slice(0)), {
		...n,
		userFlip: 0,
		adjustMaximumThr: 0,
		...o === void 0 ? {} : { userSat: o },
		cropbox: [
			0,
			a.cropTop,
			r,
			s
		]
	});
	let c = i(await e.imageData()), l = c.data;
	if (!(l instanceof Uint16Array) || $(c.width) !== r || $(c.height) !== s) return null;
	let u = l.length / (r * s);
	if (u !== 3 && u !== 4) return null;
	let d = i(i(await e.metadata()).color_data);
	return {
		data: l,
		stride: u,
		maximum: $(d.maximum),
		dataMaximum: $(d.data_maximum)
	};
}
async function o(e, t, n, r) {
	if (await e.open(new Uint8Array(t.slice(0)), {
		...n,
		userFlip: 0,
		halfSize: !0,
		adjustMaximumThr: 0
	}), !await e.imageData()) return;
	let a = i(i(await e.metadata()).color_data), o = $(a.maximum), s = F(o, $(a.data_maximum), r);
	return s === o ? void 0 : s;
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
async function c(e, t, n, r, i, c) {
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
	}(n.height, r);
	if (l.length < 2) return null;
	let u = [], d, f = new Promise((e, t) => {
		d = setTimeout(() => t(/* @__PURE__ */ Error(`the bands took over ${Math.round(c / 1e3)} s`)), c);
	});
	f.catch(() => {});
	let p = (r) => Promise.race([Promise.all(l.map((i, o) => a(u[o], e, t, n.width, i, r))), f]);
	try {
		for (let e of l) u.push(i());
		let r = typeof t.adjustMaximumThr == "number" ? t.adjustMaximumThr : .75, a = l.length < 4 ? await Promise.race([o(u[0], e, t, r), f]) : void 0, c = await p(a);
		if (!I(c)) return null;
		let d = c[0].maximum;
		if (d <= 0 || c.some((e) => e.maximum !== d)) return null;
		let m = F(d, Math.max(...c.map((e) => e.dataMaximum)), r);
		return a === void 0 && m !== d && (c = await p(m), !I(c)) ? null : s(c, l, n.width, n.height);
	} catch (e) {
		return console.warn("[libraw] band decode failed", e), null;
	} finally {
		clearTimeout(d);
		for (let e of u) e.terminate();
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
function p(e, t = !1) {
	let n = d(e.width), r = d(e.height);
	if (!(n > 0 && r > 0)) return;
	let i = n > r != d(e.raw_width) > d(e.raw_height);
	return t && i ? {
		width: r,
		height: n
	} : {
		width: n,
		height: r
	};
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
function ee(e, t = null) {
	let n = t ?? function(e) {
		let { cam_mul: t, pre_mul: n } = f(e.color_data), r = (e) => Array.isArray(e) ? e.map(d).filter((e) => e > 0) : [], i = Array.isArray(t) && d(t[0]) > 0 && d(t[2]) > 0 ? r(t) : r(n);
		return i.length >= 2 ? i : void 0;
	}(e);
	return n ? Math.max(...n) / Math.min(...n) : 1;
}
var h = -999;
function g(e, t = !1) {
	let n = f(e.fuji), r = d(f(e.metadata_common).ExposureCalibrationShift) || d(n.ExpoMidPointShift);
	if (r && (t || r !== h)) return r;
	let i = d(n.DevelopmentDynamicRange), a = i === 200 || i === 400 ? i : d(n.AutoDynamicRange);
	return a === 200 || a === 400 ? -Math.log2(a / 100) : 0;
}
// src/raf.ts
var _ = "FUJIFILMCCD-RAW", v = 28, te = 32, y = (e) => String.fromCharCode(...e), b = (e) => e.byteLength >= 15 && y(new Uint8Array(e, 0, 15)) === _, x = /^(?:FINEPIX\s+)?(?:X-PRO\d|X-E\d|X-T(?!100\b|200\b)\d+|X-H\d+S?|X-S\d+|X100(?:S|T|F|V|VI)|X70|XQ[12]|X-M[15]|X[23]0)\b/i, 
// src/srf.ts
S = "DSC-F828", C = 0x49492a00, w = 272, T = 34665, E = 37500, D = 200896, O = 0, k = {
	red: 208,
	green: 209
}, A = 12, ne = 3, re = (() => {
	let e = [
		[
			.7924,
			-.191,
			-.0777
		],
		[
			-.8226,
			1.5459,
			.2998
		],
		[
			-.1517,
			.2199,
			.6818
		],
		[
			-.7242,
			1.1401,
			.3481
		]
	], t = [
		[
			.4124564,
			.3575761,
			.1804375
		],
		[
			.2126729,
			.7151522,
			.072175
		],
		[
			.0193339,
			.119192,
			.9503041
		]
	];
	return e.map((e) => [
		0,
		1,
		2
	].map((n) => e.reduce((e, r, i) => e + r * t[i][n], 0)));
})();
function j(e) {
	let t = function(e) {
		let t = e / 100, n = t <= 66, r = n ? 255 : 329.698727446 * (t - 60) ** -.1332047592, i = n ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -.0755148492, a = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307, o = (e) => {
			let t = Math.min(1, Math.max(8e-4, e / 255));
			return t <= .04045 ? t / 12.92 : ((t + .055) / 1.055) ** 2.4;
		};
		return [
			o(r),
			o(i),
			o(a)
		];
	}(e), [n, r, i, a] = re.map((e) => e.reduce((e, n, r) => e + n * t[r], 0));
	return [
		r / n,
		1,
		r / i,
		r / a
	];
}
var ie = 2e3, ae = 12e3;
function oe(e) {
	let [t, n] = [ie, ae];
	for (let r = 0; r < 24; r++) {
		let r = (t + n) / 2;
		j(r)[0] < e ? t = r : n = r;
	}
	return j(t);
}
function M(e, t, n, r) {
	let i = /* @__PURE__ */ new Uint32Array(128);
	for (let e = 0; e < 4; e++) i[e] = r = Math.imul(r, 48828125) + 1;
	i[3] = i[3] << 1 | (i[0] ^ i[2]) >>> 31;
	for (let e = 4; e < 127; e++) i[e] = (i[e - 4] ^ i[e - 2]) << 1 | (i[e - 3] ^ i[e - 1]) >>> 31;
	for (let r = 0, a = 127; r < n; r++, a++) i[a & 127] = i[a + 1 & 127] ^ i[a + 65 & 127], e.setUint32(t + r * 4, e.getUint32(t + r * 4) ^ i[a & 127]);
}
function N(e, t) {
	let n = e.getUint16(t, !0), r = /* @__PURE__ */ new Map();
	for (let i = 0; i < n; i++) {
		let n = t + 2 + i * A, a = e.getUint16(n + 2, !0) === ne;
		r.set(e.getUint16(n, !0), a ? e.getUint16(n + 8, !0) : e.getUint32(n + 8, !0));
	}
	return {
		values: r,
		next: e.getUint32(t + 2 + n * A, !0)
	};
}
function se(e) {
	let t = new DataView(e);
	if (t.getUint32(0) !== C) return null;
	let n = N(t, t.getUint32(4, !0)).values, r = new Uint8Array(e, n.get(w) ?? e.byteLength, 8);
	if (String.fromCharCode(...r) !== S) return null;
	let i = N(t, n.get(T) ?? e.byteLength).values.get(E);
	if (i === void 0 || i >= D) return null;
	let a = D - i, o = t.getUint32(D + t.getUint8(D) * 4), s = new DataView(e.slice(i, D)), c = N(s, 0).next - i;
	M(s, c, a - c >> 2, o);
	let { values: l, next: u } = N(s, c), d = u - i;
	M(s, d, a - d >> 2, l.get(O) ?? 0);
	let f = N(s, d).values, p = (f.get(k.red) ?? 0) / (f.get(k.green) ?? 0);
	return p > 0 && Number.isFinite(p) ? p : null;
}
var e = { libraw: "0.22.1" }, t = { libraw: "0.22.3" }, 
// src/version.ts
n = ({ libraw: e }, t) => ({
	libraw: e,
	folder: `${t}libraw-${e}`
}), L = n(t, ""), R = "0.22.1+4", ce = `${L.libraw}+1`, le = [{
	...n(e, "earlier/"),
	versions: [R, "0.22.1+5"]
}], 
// src/decode.ts
z = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, ue = 65536, de = 1048576, B = (e) => 6e4 + e / 25e6 * 2e4, V = ({ width: e, height: t }) => Math.min(3e5, 6e4 + 2e3 * (e * t / 1e6)), H = 195e7, et = 16, tt = 6, U = ({ width: e, height: t }, n, r) => e * t * (r ? tt : et) + n, W = class extends Error {}, G = 5e3;
function K(e, t, n, r) {
	let i = Date.now(), a = n, o = !1, s = () => {}, c = new Promise((e, t) => {
		s = () => t(new W(`no answer within ${Math.round(a / 1e3)} s`));
	});
	c.catch(() => {});
	let l = setTimeout(s, a);
	return r.extendTime(a + G), {
		call: (e) => Promise.race([e, c]).catch((e) => {
			throw o = !0, e;
		}),
		extendTo(e) {
			e <= a || (a = e, r.extendTime(a + G), clearTimeout(l), l = setTimeout(s, Math.max(0, i + a - Date.now())));
		},
		elapsed: () => Date.now() - i,
		done(n) {
			clearTimeout(l), o ? e.discard(t) : e.release(t, n);
		}
	};
}
function q(e) {
	try {
		return e.acquire();
	} catch (e) {
		throw new z(`its worker didn't start: ${J(e)}`, {
			transient: !0,
			...nt(e) ? { outOfMemory: !0 } : {}
		});
	}
}
var J = (e) => e instanceof Error ? e.message : String(e), nt = (e) => /allocation failed|out of memory|could not be allocated|unable to deserialize cloned data/i.test(J(e)), rt = (e) => e instanceof RangeError || /\bOOM\b|bad_alloc|enlarge memory|Aborted\(/i.test(J(e)), Y = {
	asTheFileSays: -1,
	none: 0
}, it = [
	0,
	0,
	0,
	0
];
function at(e, { readAs: t, orientation: n }) {
	let r = t === R;
	return {
		first: r,
		unturned: !r && n === 0,
		gains: r ? null : function(e) {
			try {
				let t = se(e);
				return t === null ? null : oe(t);
			} catch {
				return null;
			}
		}(e)
	};
}
function ot(e, t, { unturned: n, gains: r }) {
	return {
		outputBps: 16,
		useCameraWb: !r,
		userMul: r ?? it,
		userFlip: n ? Y.none : Y.asTheFileSays,
		outputColor: 6,
		noAutoBright: !0,
		userQual: t && b(e) ? 2 : 3,
		highlight: 2,
		noAutoScale: !1,
		halfSize: !1
	};
}
var X = !1, st = {
	1: 0,
	3: 180,
	6: 90,
	8: 270
};
async function ct(e, t, n, r, { cores: i, start: a }) {
	let o = st[r ?? 1], s = P(i());
	if (X || s < 2 || o === void 0) return null;
	X = !0;
	try {
		let r = o % 180 == 0 ? n : {
			width: n.height,
			height: n.width
		}, i = await c(e, t, r, s, a, V(n));
		return !i || i.width !== r.width || i.height !== r.height ? null : {
			banded: i,
			turn: o
		};
	} finally {
		X = !1;
	}
}
function lt(e, t) {
	let n = typeof e == "object" && e ? e : {}, r = n.data !== void 0 && (d(n.width) > 0 || d(n.height) > 0), i = r ? n.data : e, a = p(t), o = r ? d(n.width) : a?.width ?? d(t.raw_width), s = r ? d(n.height) : a?.height ?? d(t.raw_height);
	if (!(i instanceof Uint8Array || i instanceof Uint16Array) || o < 2 || s < 2) throw new z("the image came without its size");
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
	throw new z(`${i.length} samples don't make ${o}×${s}`);
}
async function ut(e, t) {
	let { pool: n } = t, r = await e.read(), i = r.byteLength;
	if (i < ue) throw new z(`the file is too small (${i} bytes)`);
	let a = at(r, e), o = ot(r, t.fujifilmFaster(), a), s = !e.background && P(t.cores()) > 1 && function(e) {
		if (e.byteLength < 60 || !b(e)) return !1;
		let t = new Uint8Array(e, v, te), n = t.indexOf(0);
		return x.test(y(n === -1 ? t : t.subarray(0, n)).trim());
	}(r), c = q(n), f = K(n, c, B(i), e), h, _ = !1, S = !1;
	try {
		await f.call(c.open(new Uint8Array(s ? r.slice(0) : r), o));
		let n = await f.call(c.metadata()) ?? {};
		(h = p(n, a.unturned)) && f.extendTo(V(h));
		let v = !!h && U(h, i, !1) > H, te = !e.fullSize && !!h && !!e.targetEdge && Math.floor(Math.max(h.width, h.height) / 2) >= e.targetEdge;
		if (v || te) {
			let t = await e.read().catch((e) => {
				if (v) throw new z(`the file couldn't be read again: ${J(e)}`, { transient: !0 });
				return null;
			});
			t && (_ = !0, await f.call(c.open(new Uint8Array(t), {
				...o,
				halfSize: _
			})));
		}
		let y = s && !_ && h ? await ct(r, o, h, a.unturned ? 1 : e.orientation, t) : null;
		s && !y && h && f.extendTo(f.elapsed() + V(h)), S = !!y;
		let b = y ? {
			data: y.banded.pixels,
			width: y.banded.width,
			height: y.banded.height
		} : await f.call(c.imageData());
		if (!b) throw new z("LibRaw gave no image");
		let { data: x, width: C, height: w, channels: T, uncertain: E } = lt(b, n), D = ee(n, a.gains), O = g(n, a.first), k = g(n), A = _ && !!h && 2 * C <= h.width + 2;
		return console.log(`[libraw] ${C}×${w}, ${x instanceof Uint16Array ? 16 : 8}-bit, ×${D.toFixed(2)} white point` + (O ? `, ${(-O).toFixed(2)} EV exposure bias` : "") + (A ? ", half size" : "") + (y ? `, ${y.banded.bands} bands` : "") + ` in ${(f.elapsed() / 1e3).toFixed(1)} s`), {
			kind: "samples",
			width: C,
			height: w,
			data: x,
			channels: T,
			curve: l,
			matrix: u,
			gain: D * 2 ** -O,
			oriented: !0,
			...y?.turn ? { turn: y.turn } : {},
			checkColour: !(d(n.is_foveon) > 0),
			...E ? { uncertain: E } : {},
			...m(n),
			...k ? { rawExposureBias: k } : {},
			...A && h ? {
				sourceWidth: h.width,
				sourceHeight: h.height
			} : {},
			...A && v ? { sizeLimited: !0 } : {}
		};
	} catch (e) {
		throw dt(e, h, _ && !!h && U(h, i, !1) > H);
	} finally {
		f.done(S ? i : h && U(h, i, _));
	}
}
function dt(e, t, n) {
	return e instanceof z ? e : e instanceof W ? new z(e.message, { timedOut: !0 }) : nt(e) ? new z(J(e), { outOfMemory: !0 }) : n && t && rt(e) ? new z(`too large to decode (${t.width}×${t.height}): ${J(e)}`, { tooLarge: !0 }) : new z(J(e), { transient: !0 });
}
var en = {
	useCameraWb: !0,
	userMul: it,
	userFlip: Y.asTheFileSays,
	halfSize: !1
};
async function tn(e, { pool: t }) {
	let n = await e.read();
	if (n.byteLength < de) return null;
	let r = q(t), i = K(t, r, B(n.byteLength), e);
	try {
		await i.call(r.open(new Uint8Array(n), en));
		let t = await i.call(r.metadata());
		if (!t) return null;
		let a = g(t);
		return {
			...p(t, e.orientation === 0),
			...m(t),
			...a ? { rawExposureBias: a } : {}
		};
	} finally {
		i.done();
	}
}
// src/libraw.ts
var nn = (e) => typeof e == "object" && e ? e : void 0, rn = 64e7, an = 3e4;
function on(e, { restAfterMs: t } = {}) {
	let n = /* @__PURE__ */ new Set(), r = [], i = /* @__PURE__ */ new Set(), a, o, s = !1, c = () => {
		let t = e();
		return n.add(t), t;
	}, l = (e) => {
		n.delete(e), i.delete(e), e.terminate();
	}, u = () => {
		if (a = void 0, r.length === n.size) for (let e of [...i]) {
			r.splice(r.indexOf(e), 1);
			try {
				r.push(c());
			} catch (e) {
				console.warn("[libraw] an instance couldn't be replaced", e);
			}
			l(e);
		}
	}, d = () => {
		o = void 0;
		for (let e of [...n]) l(e);
		r.length = 0;
	}, f = () => {
		s || r.length !== n.size || (t !== void 0 && (o ??= setTimeout(d, t)), i.size > 0 && (a ??= setTimeout(u, an)));
	}, p = () => {
		clearTimeout(a), clearTimeout(o), a = o = void 0;
	};
	return {
		warm() {
			try {
				for (; n.size < 3;) r.push(c());
			} catch (e) {
				console.warn("[libraw] an instance couldn't be started", e);
			}
		},
		acquire() {
			return p(), r.pop() ?? c();
		},
		release(e, t = 0) {
			!s && n.has(e) && (t > rn && i.add(e), r.push(e), f());
		},
		discard(e) {
			l(e), f();
		},
		dispose() {
			s = !0, p(), d();
		}
	};
}
// src/index.ts
var sn = "libraw", cn = /* @__PURE__ */ ".nef,.cr2,.cr3,.arw,.arq,.dng,.orf,.raf,.pef,.srw,.rw2,.iiq,.3fr,.nrw,.kdc,.mos,.mrw,.erf,.sr2,.x3f,.srf,.dcr,.rwl,.fff,.gpr,.mef,.crw,.raw,.mdc".split(","), Z = "fujifilmRawDecode", ln = [{
	key: Z,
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
function un(e, t) {
	let n = ({ readAs: n }) => (n === void 0 ? void 0 : t.get(n)) ?? e;
	return {
		id: sn,
		label: `LibRaw ${L.libraw}`,
		version: ce,
		readsAs: [...t.keys()],
		extensions: cn,
		concurrency: 3,
		runsToEnd: !0,
		decode: (e, t) => ut(t, n(t)),
		readInfo: (e, t) => tn(t, n(t)),
		warm: () => e.pool.warm()
	};
}
var dn = 3e5, Q = null;
function r(e) {
	let t = ({ folder: t }, n) => {
		let r = () => function(e) {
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
				metadata: async () => nn(await r("metadata", [!0])),
				imageData: () => r("imageData", []),
				terminate: () => t.terminate()
			};
		}(e.assetUrl(`dist/${t}/worker.js`));
		return {
			pool: on(r, n),
			start: r,
			fujifilmFaster: () => e.settings.get(Z, "best") === "faster",
			cores: () => globalThis.navigator?.hardwareConcurrency
		};
	}, n = t(L), r = new Map(le.flatMap((e) => {
		let n = t(e, { restAfterMs: dn });
		return e.versions.map((e) => [e, n]);
	}));
	Q = () => {
		for (let { pool: e } of /* @__PURE__ */ new Set([n, ...r.values()])) e.dispose();
	}, e.registerSettings({
		title: "LibRaw Decoder",
		fields: ln,
		keywords: [
			"RAW",
			"decoder",
			"Fujifilm",
			"X-Trans",
			"LibRaw"
		]
	}), e.library.registerDecoder(un(n, r));
}
function er() {
	Q?.(), Q = null;
}
export { sn as DECODER_ID, cn as EXTENSIONS, Z as FUJIFILM_SETTING, r as activate, er as deactivate, un as libRawDecoder };

//# sourceMappingURL=index.js.map