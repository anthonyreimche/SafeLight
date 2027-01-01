// src/colour.ts
var e = {
	1: 5500,
	2: 4200,
	3: 2850,
	4: 5500,
	9: 5500,
	10: 6500,
	11: 7500,
	12: 6400,
	13: 5e3,
	14: 4200,
	15: 3450,
	17: 2850,
	18: 5500,
	19: 6500,
	20: 5500,
	21: 6500,
	22: 7500,
	23: 5e3,
	24: 3200
}, t = [
	.412453,
	.35758,
	.180423,
	.212671,
	.71516,
	.072169,
	.019334,
	.119193,
	.950227
], n = [
	.95047,
	1,
	1.08883
], r = [
	1,
	0,
	0,
	0,
	1,
	0,
	0,
	0,
	1
];
function i(e, t) {
	let n = [];
	for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) n.push(e[3 * r] * t[i] + e[3 * r + 1] * t[3 + i] + e[3 * r + 2] * t[6 + i]);
	return n;
}
function a(e, t) {
	return [
		e[0] * t[0] + e[1] * t[1] + e[2] * t[2],
		e[3] * t[0] + e[4] * t[1] + e[5] * t[2],
		e[6] * t[0] + e[7] * t[1] + e[8] * t[2]
	];
}
function o(e) {
	let [t, n, r, i, a, o, s, c, l] = e, u = a * l - o * c, d = o * s - i * l, f = i * c - a * s, p = t * u + n * d + r * f;
	if (!Number.isFinite(p) || Math.abs(p) < 1e-12) return;
	let m = 1 / p;
	return [
		u * m,
		(r * c - n * l) * m,
		(n * o - r * a) * m,
		d * m,
		(t * l - r * s) * m,
		(r * i - t * o) * m,
		f * m,
		(n * s - t * c) * m,
		(t * a - n * i) * m
	];
}
var s = (e) => [
	e[0],
	0,
	0,
	0,
	e[1],
	0,
	0,
	0,
	e[2]
];
function c([e, t]) {
	let n = (e - .332) / (.1858 - t);
	return ((449 * n + 3525) * n + 6823.3) * n + 5520.33;
}
function l(e, t) {
	let n = Math.max(...t);
	return i(e, s([
		n / t[0],
		n / t[1],
		n / t[2]
	]));
}
function u([e, t, n]) {
	let r = e + t + n;
	return r > 0 && Number.isFinite(r) ? [e / r, t / r] : void 0;
}
function d(e, t) {
	if (!e) return {};
	let n = t ? c(t) : void 0;
	return {
		asShotMultipliers: [
			e[1] / e[0],
			1,
			e[1] / e[2]
		],
		...n !== void 0 && Number.isFinite(n) ? { colorTemperature: Math.round(n / 10) * 10 } : {}
	};
}
new Uint32Array((/* @__PURE__ */ new Float32Array(1)).buffer);
var f = null, 
// src/tiff.ts
p = {
	NewSubFileType: 254,
	ImageWidth: 256,
	ImageLength: 257,
	BitsPerSample: 258,
	Compression: 259,
	PhotometricInterpretation: 262,
	Make: 271,
	Model: 272,
	StripOffsets: 273,
	Orientation: 274,
	SamplesPerPixel: 277,
	RowsPerStrip: 278,
	StripByteCounts: 279,
	PlanarConfiguration: 284,
	Predictor: 317,
	TileWidth: 322,
	TileLength: 323,
	TileOffsets: 324,
	TileByteCounts: 325,
	SubIFDs: 330,
	SampleFormat: 339,
	CFARepeatPatternDim: 33421,
	CFAPattern: 33422,
	CFAPlaneColor: 50710,
	LinearizationTable: 50712,
	BlackLevel: 50714,
	WhiteLevel: 50717,
	DefaultCropOrigin: 50719,
	DefaultCropSize: 50720,
	ColorMatrix1: 50721,
	ColorMatrix2: 50722,
	CameraCalibration1: 50723,
	CameraCalibration2: 50724,
	AnalogBalance: 50727,
	AsShotNeutral: 50728,
	AsShotWhiteXY: 50729,
	CalibrationIlluminant1: 50778,
	CalibrationIlluminant2: 50779,
	ActiveArea: 50829,
	CameraCalibrationSignature: 50931,
	ProfileCalibrationSignature: 50932
}, m = {
	None: 1,
	Deflate: 8,
	DeflateLegacy: 32946,
	NikonNEF: 34713
}, h = {
	1: 1,
	2: 1,
	3: 2,
	4: 4,
	5: 8,
	6: 1,
	7: 1,
	8: 2,
	9: 4,
	10: 8,
	11: 4,
	12: 8,
	13: 4
}, g = 64, _ = 16, v = class {
	view;
	le;
	base;
	ifds = [];
	constructor(e, t = 0) {
		this.view = e instanceof ArrayBuffer ? new DataView(e) : e, this.base = t;
		let n = this.view.getUint16(t, !1);
		if (n !== 18761 && n !== 19789) throw Error("Not a TIFF stream");
		if (this.le = n === 18761, this.u16(t + 2) !== 42) throw Error("Bad TIFF magic");
		this.collect(this.u32(t + 4), /* @__PURE__ */ new Set(), 0);
	}
	u16(e) {
		return this.view.getUint16(e, this.le);
	}
	u32(e) {
		return this.view.getUint32(e, this.le);
	}
	collect(e, t, n) {
		let r = e;
		for (; r > 0 && !t.has(r) && n < 8;) {
			t.add(r);
			let e = this.base + r;
			if (e < 0 || e + 2 > this.view.byteLength) return;
			if (this.ifds.length >= g) throw Error(`More than ${g} TIFF IFDs`);
			let i = this.u16(e), a = /* @__PURE__ */ new Map(), o = e + 2;
			for (let e = 0; e < i && !(o + 12 > this.view.byteLength); e++) {
				let e = this.u16(o);
				a.set(e, {
					tag: e,
					type: this.u16(o + 2),
					count: this.u32(o + 4),
					valueOffset: o + 8
				}), o += 12;
			}
			this.ifds.push(a);
			let s = a.get(p.SubIFDs);
			if (s) {
				if (s.count > _) throw Error(`More than ${_} SubIFDs in one IFD`);
				for (let e of this.values(s)) this.collect(e, t, n + 1);
			}
			r = o + 4 <= this.view.byteLength ? this.u32(o) : 0;
		}
	}
	dataOffset(e) {
		return (h[e.type] ?? 1) * e.count <= 4 ? e.valueOffset : this.base + this.u32(e.valueOffset);
	}
	values(e, t = e.count) {
		let n = h[e.type] ?? 1, r = this.dataOffset(e), i = [], a = this.view, o = Math.min(e.count, t);
		for (let t = 0; t < o; t++) {
			let o = r + t * n;
			if (o + n > a.byteLength) break;
			switch (e.type) {
				case 1:
				case 7:
					i.push(a.getUint8(o));
					break;
				case 6:
					i.push(a.getInt8(o));
					break;
				case 3:
					i.push(this.u16(o));
					break;
				case 8:
					i.push(a.getInt16(o, this.le));
					break;
				case 4:
				case 13:
					i.push(this.u32(o));
					break;
				case 9:
					i.push(a.getInt32(o, this.le));
					break;
				case 5: {
					let e = this.u32(o), t = this.u32(o + 4);
					i.push(t === 0 ? 0 : e / t);
					break;
				}
				case 10: {
					let e = a.getInt32(o, this.le), t = a.getInt32(o + 4, this.le);
					i.push(t === 0 ? 0 : e / t);
					break;
				}
				case 11:
					i.push(a.getFloat32(o, this.le));
					break;
				case 12:
					i.push(a.getFloat64(o, this.le));
					break;
				default: i.push(a.getUint8(o));
			}
		}
		return i;
	}
	first(e) {
		if (e) return this.values(e, 1)[0];
	}
	ascii(e) {
		if (!e || e.type !== 2) return;
		let t = this.dataOffset(e), n = "";
		for (let r = 0; r < e.count; r++) {
			let e = t + r;
			if (e + 1 > this.view.byteLength) break;
			let i = this.view.getUint8(e);
			if (i === 0) break;
			n += String.fromCharCode(i);
		}
		return n.trim() || void 0;
	}
}, 
// src/linear.ts
y = 195e7, b = 16, x = 65536, S = 3, C = 1, w = 0, T = {
	None: 1,
	Horizontal: 2,
	FloatingPoint: 3,
	HorizontalX2: 34892,
	HorizontalX4: 34893,
	FloatingPointX2: 34894,
	FloatingPointX4: 34895
}, E = /* @__PURE__ */ new Map([
	[T.None, 0],
	[T.Horizontal, 1],
	[T.HorizontalX2, 2],
	[T.HorizontalX4, 4]
]), D = /* @__PURE__ */ new Map([
	[T.None, 0],
	[T.FloatingPoint, 1],
	[T.FloatingPointX2, 2],
	[T.FloatingPointX4, 4]
]), O = /* @__PURE__ */ new Set([
	m.None,
	m.Deflate,
	m.DeflateLegacy
]), k = (e) => e !== void 0 && Number.isInteger(e) && e >= 1, A = {
	3: 180,
	6: 90,
	8: 270
};
function j(e) {
	let t = M(e);
	return t === null || typeof t == "string" ? null : t.float ? "float" : "integer";
}
function M(e) {
	let t = null;
	for (let n of e.ifds) {
		if (e.first(n.get(p.PhotometricInterpretation)) !== 34892 || (e.first(n.get(p.NewSubFileType)) ?? w) !== w) continue;
		let r = e.first(n.get(p.ImageWidth)), i = e.first(n.get(p.ImageLength));
		k(r) && k(i) && (!t || r * i > t.width * t.height) && (t = {
			ifd: n,
			width: r,
			height: i
		});
	}
	if (!t) return null;
	let { ifd: n, width: r, height: i } = t, a = (t) => e.first(n.get(t)), o = a(p.SamplesPerPixel) ?? 1, s = a(p.BitsPerSample) ?? 1, c = a(p.SampleFormat) === S, l = a(p.Compression) ?? m.None, u = a(p.Predictor) ?? T.None, d = (c ? D : E).get(u);
	if (o !== 1 && o !== 3) return `${o} samples a pixel`;
	if (!(c ? [
		16,
		24,
		32
	] : [
		8,
		16,
		32
	]).includes(s)) return `${s}-bit ${c ? "floating-point" : "integer"} samples`;
	if (!O.has(l)) return `compression ${l}`;
	if (d === void 0) return `predictor ${u}`;
	if ((a(p.PlanarConfiguration) ?? C) !== C) return "planar samples";
	let f = n.has(p.TileOffsets), h = f ? a(p.TileWidth) : r, g = f ? a(p.TileLength) : Math.min(i, a(p.RowsPerStrip) ?? i);
	if (!k(h) || !k(g)) return "no tile or strip size";
	let _ = Math.ceil(r / h), v = _ * Math.ceil(i / g), y = n.get(f ? p.TileOffsets : p.StripOffsets), b = n.get(f ? p.TileByteCounts : p.StripByteCounts);
	return !y || !b || y.count < v || b.count < v ? `fewer ${f ? "tiles" : "strips"} than the image needs` : {
		ifd: n,
		width: r,
		height: i,
		samples: o,
		bytesPerSample: s / 8,
		float: c,
		compressed: l !== m.None,
		predictorStep: d,
		chunkWidth: h,
		chunkHeight: g,
		across: _,
		offsets: e.values(y, v),
		counts: e.values(b, v)
	};
}
async function N(c) {
	let f;
	try {
		f = new v(c.buffer);
	} catch (e) {
		return { rejected: `not a readable DNG (${P(e)})` };
	}
	let m = M(f);
	if (m === null) return { rejected: "no linear DNG image in the file" };
	if (typeof m == "string") return { rejected: `linear DNG with ${m}` };
	let h = ee(f, m);
	if (!(h.width >= 1 && h.height >= 1)) return { rejected: "the DNG's crop leaves no image" };
	let g = {
		rejected: `too large to decode (${h.width}×${h.height})`,
		tooLarge: !0
	};
	if (h.width * h.height > 268435456) return g;
	let _ = c.memoryBudget ?? y, x = (e) => I(h, e).pixels * b + c.buffer.byteLength <= _, S = Math.min(h.width, h.height) >= 2, C = S && !!c.targetEdge && Math.floor(Math.max(h.width, h.height) / 2) >= c.targetEdge;
	if (!x(S)) return g;
	let w = {
		rejected: `out of memory for ${h.width}×${h.height} now`,
		transient: !0
	}, T = f.ifds[0], E = A[f.first(T.get(p.Orientation)) ?? 1] ?? 0, D = C || !x(!1), O;
	try {
		O = await z(new Uint8Array(c.buffer), f, m, h, D, E);
	} catch (e) {
		if (!(e instanceof RangeError)) return F(e);
		if (D || !S) return w;
		D = !0;
		try {
			O = await z(new Uint8Array(c.buffer), f, m, h, D, E);
		} catch (e) {
			return e instanceof RangeError ? w : F(e);
		}
	}
	let k = function(c) {
		let f = c.asShotNeutral && c.asShotNeutral.every((e) => e > 0) ? c.asShotNeutral : void 0, p = function(t) {
			let n = t.find((e) => e.illuminant === 21);
			if (n) return n;
			let r = t.filter((t) => e[t.illuminant]);
			if (r.length === 0) return t[t.length - 1];
			let i = (t) => Math.abs(e[t.illuminant] - 6500);
			return r.reduce((e, t) => i(t) < i(e) ? t : e);
		}(c.calibrations);
		if (!p) return {
			cameraToSrgb: l(r, f ?? [
				1,
				1,
				1
			]),
			...d(f)
		};
		let m = c.asShotWhiteXY, h = m ? [
			m[0] / n[0],
			m[1] / n[1],
			(1 - m[0] - m[1]) / n[2]
		] : [
			1,
			1,
			1
		], g = i(i(i(s(c.analogBalance ?? [
			1,
			1,
			1
		]), p.cameraCalibration ?? r), p.colorMatrix), s(h)), _ = i(g, t), v = a(_, [
			1,
			1,
			1
		]);
		if (!v.every((e) => e > 0)) return { cameraToSrgb: r };
		let y = o(_.map((e, t) => e / v[Math.floor(t / 3)]));
		if (!y) return { cameraToSrgb: r };
		let b = f ?? v, x = o(g), S = m ?? (f && x ? u(a(x, f)) : void 0);
		return {
			cameraToSrgb: l(y, b),
			...f || m ? d(b, S) : {}
		};
	}(J(f, T, m));
	{
		let e = O, [t, n, r, i, a, o, s, c, l] = m.samples === 3 ? k.cameraToSrgb : [
			1,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			1
		];
		for (let u = 0; u < e.length; u += 4) {
			let d = e[u], f = e[u + 1], p = e[u + 2], m = t * d + n * f + r * p, h = i * d + a * f + o * p, g = s * d + c * f + l * p;
			e[u] = m - m === 0 ? m : 0, e[u + 1] = h - h === 0 ? h : 0, e[u + 2] = g - g === 0 ? g : 0, e[u + 3] = 1;
		}
	}
	let { width: j, height: N } = I(h, D), L = E === 90 || E === 270;
	return {
		data: O,
		width: L ? N : j,
		height: L ? j : N,
		oriented: !0,
		...m.samples === 3 && k.colorTemperature ? { colorTemperature: k.colorTemperature } : {},
		...m.samples === 3 && k.asShotMultipliers ? { asShotMultipliers: k.asShotMultipliers } : {},
		...D ? {
			sourceWidth: L ? h.height : h.width,
			sourceHeight: L ? h.width : h.height
		} : {},
		...D && !C ? { sizeLimited: !0 } : {}
	};
}
var P = (e) => e instanceof Error ? e.message : String(e), F = (e) => ({ rejected: `the linear DNG's data can't be read (${P(e)})` });
function I(e, t) {
	let n = t ? e.width >> 1 : e.width, r = t ? e.height >> 1 : e.height;
	return {
		width: n,
		height: r,
		pixels: n * r
	};
}
function ee(e, { ifd: t, width: n, height: r }) {
	let i = (n, r) => {
		let i = t.get(n), a = i ? e.values(i, r.length) : [];
		return r.map((e, t) => Number.isFinite(a[t]) ? a[t] : e);
	}, [a, o, s, c] = i(p.ActiveArea, [
		0,
		0,
		r,
		n
	]), [l, u] = i(p.DefaultCropOrigin, [0, 0]), [d, f] = i(p.DefaultCropSize, [c - o, s - a]), m = Math.max(0, Math.min(n, Math.round(o + l))), h = Math.max(0, Math.min(r, Math.round(a + u)));
	return {
		x: m,
		y: h,
		width: Math.max(0, Math.min(n - m, Math.round(d))),
		height: Math.max(0, Math.min(r - h, Math.round(f)))
	};
}
function L(e, { ifd: t, samples: n, float: r, bytesPerSample: i }) {
	let a = (n) => {
		let r = t.get(n);
		return r ? e.values(r, x).filter(Number.isFinite) : [];
	}, o = r ? [] : a(p.LinearizationTable), s = a(p.BlackLevel), c = a(p.WhiteLevel), l = r ? 1 : o.length ? o[o.length - 1] : 2 ** (8 * i) - 1, u = Array.from({ length: n }, (e, t) => {
		let r = s.filter((e, r) => r % n === t);
		return r.length ? r.reduce((e, t) => e + t, 0) / r.length : s[0] ?? 0;
	});
	return {
		black: u,
		scale: u.map((e, t) => {
			let n = c[t] ?? c[0] ?? l;
			return n > e ? 1 / (n - e) : 1;
		}),
		...o.length ? { table: o } : {}
	};
}
var R = 8;
async function z(e, t, n, r, i, a) {
	let { width: o, height: s, pixels: c } = I(r, i), l = new Float32Array(c * 4), u = {
		crop: r,
		half: i,
		width: o,
		height: s,
		...function(e, t, n) {
			switch (n) {
				case 90: return {
					base: 4 * (t - 1),
					dx: 4 * t,
					dy: -4
				};
				case 180: return {
					base: 4 * (e * t - 1),
					dx: -4,
					dy: -4 * e
				};
				case 270: return {
					base: 4 * (e - 1) * t,
					dx: -4 * t,
					dy: 4
				};
				default: return {
					base: 0,
					dx: 4,
					dy: 4 * e
				};
			}
		}(o, s, a)
	}, d = L(t, n), { chunkWidth: f, chunkHeight: p, across: m, offsets: h, counts: g } = n, _ = [];
	for (let e = 0; e < h.length; e++) {
		let t = Math.floor(e / m) * p, i = e % m * f;
		t < r.y + r.height && t + p > r.y && i < r.x + r.width && i + f > r.x && t < n.height && _.push(e);
	}
	for (let r = 0; r < _.length; r += R) {
		let i = _.slice(r, r + R), a = i.map((r) => {
			let i = t.base + h[r], a = i + g[r];
			if (!(g[r] >= 1) || !(a <= e.length)) throw Error(`${B(n)} ${r} runs past the end of the file`);
			return e.subarray(i, a);
		}), o = n.compressed ? await Promise.all(a.map((e, t) => H(e, V(n, i[t])))) : a;
		i.forEach((e, r) => U(n, d, e, o[r], t.le, u, l));
	}
	return l;
}
var B = (e) => e.across > 1 || e.chunkWidth < e.width ? "tile" : "strip";
function V(e, t) {
	let n = Math.floor(t / e.across) * e.chunkHeight;
	return Math.min(e.chunkHeight, e.height - n) * e.chunkWidth * e.samples * e.bytesPerSample;
}
async function H(e, t) {
	let n = new ReadableStream({ start(t) {
		t.enqueue(e), t.close();
	} }).pipeThrough(new DecompressionStream("deflate")).getReader(), r = new Uint8Array(t), i = 0;
	try {
		for (; i < t;) {
			let { done: e, value: a } = await n.read();
			if (e) break;
			let o = Math.min(a.length, t - i);
			r.set(a.subarray(0, o), i), i += o;
		}
	} finally {
		n.cancel().catch(() => {});
	}
	return i < t ? r.subarray(0, i) : r;
}
function U(e, t, n, r, i, a, o) {
	let { chunkWidth: s, chunkHeight: c, across: l, samples: u, bytesPerSample: d, width: f, height: p } = e, m = Math.floor(n / l) * c, h = n % l * s, g = Math.min(c, p - m), _ = s * u, v = _ * d, y = g * v;
	if (r.length < y) throw Error(`${B(e)} ${n} holds ${r.length} bytes of ${y}`);
	let b = {
		values: new Float32Array(_),
		deltas: new Uint8Array(v),
		bytes: new Uint8Array(v),
		codes: function(e, t) {
			return e === 1 ? new Uint8Array(t) : e === 2 ? new Uint16Array(t) : new Uint32Array(t);
		}(d, _)
	}, { values: x } = b, { black: S, scale: C, table: w } = t, { crop: T, half: E, base: D, dx: O, dy: k } = a, A = Math.max(h, T.x), j = Math.min(h + s, f, T.x + T.width), M = E ? .25 : 1;
	for (let t = 0; t < g; t++) {
		let n = m + t - T.y;
		if (n < 0 || n >= T.height) continue;
		let s = E ? n >> 1 : n;
		if (!(s >= a.height)) {
			W(e, r.subarray(t * v, (t + 1) * v), i, b);
			for (let e = A; e < j; e++) {
				let t = e - T.x, n = E ? t >> 1 : t;
				if (n >= a.width) continue;
				let r = D + n * O + s * k, i = (e - h) * u;
				for (let e = 0; e < u; e++) {
					let t = x[i + e];
					w && (t = w[Math.max(0, Math.min(w.length - 1, t))]), (t = (t - S[e]) * C[e]) - t !== 0 && (t = 0), u === 1 ? (o[r] += t * M, o[r + 1] += t * M, o[r + 2] += t * M) : o[r + e] += t * M;
				}
			}
		}
	}
}
function W(e, t, n, r) {
	let { samples: i, bytesPerSample: a, float: o, predictorStep: s } = e, { values: c, deltas: l, bytes: u } = r, d = c.length, f = s * i;
	if (o && f > 0) {
		l.set(t);
		for (let e = f; e < l.length; e++) l[e] = l[e] + l[e - f] & 255;
		for (let e = 0; e < d; e++) for (let t = 0; t < a; t++) u[e * a + t] = l[t * d + e];
		G(u, a, !1, c);
	} else o ? G(t, a, n, c) : te(t, n, f, r);
}
function G(e, t, n, r) {
	let i = new DataView(e.buffer, e.byteOffset, e.byteLength), a = r.length;
	if (t === 4) for (let e = 0; e < a; e++) r[e] = i.getFloat32(4 * e, n);
	else if (t === 2) {
		let e = function() {
			if (f) return f;
			let e = /* @__PURE__ */ new Float32Array(65536);
			for (let t = 0; t < 65536; t++) {
				let n = t & 32768 ? -1 : 1, r = t >>> 10 & 31, i = t & 1023;
				r === 0 ? e[t] = n * i * 2 ** -24 : r === 31 ? e[t] = i ? NaN : n * 1e400 : e[t] = n * (1 + i / 1024) * 2 ** (r - 15);
			}
			return f = e, e;
		}();
		for (let t = 0; t < a; t++) r[t] = e[i.getUint16(2 * t, n)];
	} else for (let t = 0, i = 0; t < a; t++, i += 3) r[t] = n ? q(e[i + 2], e[i + 1], e[i]) : q(e[i], e[i + 1], e[i + 2]);
}
function te(e, t, n, { values: r, codes: i }) {
	let a = new DataView(e.buffer, e.byteOffset, e.byteLength), o = r.length, s = i.BYTES_PER_ELEMENT;
	for (let n = 0; n < o; n++) i[n] = s === 1 ? e[n] : s === 2 ? a.getUint16(2 * n, t) : a.getUint32(4 * n, t);
	if (n > 0) for (let e = n; e < o; e++) i[e] += i[e - n];
	for (let e = 0; e < o; e++) r[e] = i[e];
}
var K = Float64Array.from({ length: 128 }, (e, t) => 2 ** (t - 63));
function q(e, t, n) {
	let r = e & 128 ? -1 : 1, i = e & 127, a = t << 8 | n;
	return i === 127 ? a ? NaN : r * 1e400 : i === 0 ? r * a * 2 ** -78 : r * (1 + a / 65536) * K[i];
}
function J(e, t, { ifd: n }) {
	let r = (e) => n.get(e) ?? t.get(e), i = (t, n) => {
		let i = r(t);
		if (i?.count !== n) return;
		let a = e.values(i);
		return a.length === n && a.every(Number.isFinite) ? a : void 0;
	}, a = (e) => {
		let t = i(e, 3);
		return t && [
			t[0],
			t[1],
			t[2]
		];
	}, o = Y(e, r(p.CameraCalibrationSignature)), s = o === "" || o === Y(e, r(p.ProfileCalibrationSignature)), c = [], l = [[
		p.ColorMatrix1,
		p.CalibrationIlluminant1,
		p.CameraCalibration1
	], [
		p.ColorMatrix2,
		p.CalibrationIlluminant2,
		p.CameraCalibration2
	]];
	for (let [e, t, n] of l) {
		let r = i(e, 9);
		if (!r) break;
		let a = s ? i(n, 9) : void 0;
		c.push({
			illuminant: i(t, 1)?.[0] ?? 0,
			colorMatrix: r,
			...a ? { cameraCalibration: a } : {}
		});
	}
	let u = i(p.AsShotWhiteXY, 2), d = a(p.AnalogBalance), f = a(p.AsShotNeutral);
	return {
		calibrations: c,
		...d ? { analogBalance: d } : {},
		...f ? { asShotNeutral: f } : {},
		...u ? { asShotWhiteXY: [u[0], u[1]] } : {}
	};
}
function Y(e, t) {
	return t ? String.fromCharCode(...e.values(t, 256).filter((e) => e !== 0)).trim() : "";
}
// src/pixels.ts
var X = {
	R: 0,
	G: 1,
	B: 2
};
function Z(e, t, n, r) {
	let i = new Uint16Array(n);
	if (t === 8) {
		for (let t = 0; t < n && t < e.length; t++) i[t] = e[t];
		return i;
	}
	if (t === 16) {
		let t = new DataView(e.buffer, e.byteOffset, e.byteLength);
		for (let a = 0; a < n && (a + 1) * 2 <= e.length; a++) i[a] = t.getUint16(a * 2, r);
		return i;
	}
	let a = 0, o = 0, s = 0;
	for (let r = 0; r < n; r++) {
		for (; o < t;) a = a << 8 | (s < e.length ? e[s++] : 0), o += 8;
		o -= t, i[r] = a >>> o & (1 << t) - 1;
	}
	return i;
}
function ne(e, t, n, r = [
	1,
	1,
	1
]) {
	let i = r[1] || 1, a = r[0] / i, o = r[2] / i, s = new Float32Array(t * n * 4);
	for (let t = 0, n = 0; t < e.length; t += 3, n += 4) {
		let r = e[t] >= .9995, i = e[t + 1] >= .9995, c = e[t + 2] >= .9995, l = Math.max(0, e[t] * a), u = Math.max(0, e[t + 1]), d = Math.max(0, e[t + 2] * o);
		if (r || i || c) {
			let e = Math.max(l, u, d);
			r && (l = e), i && (u = e), c && (d = e);
		}
		s[n] = l, s[n + 1] = u, s[n + 2] = d, s[n + 3] = 1;
	}
	return s;
}
// src/mosaic.ts
var Q = [
	0,
	1,
	1,
	2
];
function re(e) {
	let t = new v(e), n = function(e) {
		let t = null;
		for (let n of e.ifds) {
			if (e.first(n.get(p.PhotometricInterpretation)) !== 32803) continue;
			let r = e.first(n.get(p.ImageWidth)) ?? 0, i = e.first(n.get(p.ImageLength)) ?? 0;
			if (r < 2 || i < 2) continue;
			let a = {
				ifd: n,
				width: r,
				height: i,
				compression: e.first(n.get(p.Compression)) ?? 1,
				bitsPerSample: e.first(n.get(p.BitsPerSample)) ?? 16
			};
			(!t || r * i > t.width * t.height) && (t = a);
		}
		return t;
	}(t);
	if (!n) return { rejected: "no RAW image in the file that can be read here" };
	if (n.compression !== m.None) return { rejected: `compression ${n.compression}` };
	let r = function(e, t, n) {
		let { ifd: r, width: i, height: a, bitsPerSample: o } = n;
		if (i * a > 268435456) return null;
		let s = function(e, t, n) {
			let r = n.get(p.StripOffsets), i = n.get(p.StripByteCounts);
			if (!r || !i) return null;
			let a = t.values(r), o = t.values(i, a.length);
			if (o.length < a.length) return null;
			let s = 0;
			for (let n = 0; n < a.length; n++) {
				let r = t.base + a[n];
				if (r < 0 || r + o[n] > e.byteLength) return null;
				s += o[n];
			}
			if (s <= 0 || s > e.byteLength) return null;
			let c = new Uint8Array(s), l = 0;
			for (let n = 0; n < a.length; n++) c.set(new Uint8Array(e, t.base + a[n], o[n]), l), l += o[n];
			return c;
		}(e, t, r);
		if (!s || s.length < function(e, t, n) {
			return e === 8 || e === 16 ? t * n * e / 8 : Math.ceil(t * e / 8) * n;
		}(o, i, a)) return null;
		let c = function(e, t, n, r, i) {
			if (t === 8 || t === 16) return Z(e, t, n * r, i);
			let a = new Uint16Array(n * r), o = Math.ceil(n * t / 8);
			for (let s = 0; s < r; s++) {
				let r = s * o;
				if (r >= e.length) break;
				let c = e.subarray(r, r + o);
				a.set(Z(c, t, n, i), s * n);
			}
			return a;
		}(s, o, i, a, t.le);
		if (c.length < i * a) return null;
		let l = function(e, t) {
			let n = t.get(p.LinearizationTable);
			if (!n) return;
			let r = e.values(n);
			return r.length ? r : void 0;
		}(t, r);
		l && function(e, t) {
			let n = t.length - 1;
			if (n < 0) return e;
			for (let r = 0; r < e.length; r++) {
				let i = e[r];
				e[r] = t[i < n ? i : n];
			}
			return e;
		}(c, l);
		let { black: u, white: d } = function(e, t, n) {
			let r = 0, i = t.get(p.BlackLevel);
			if (i) {
				let t = e.values(i);
				t.length && (r = t.reduce((e, t) => e + t, 0) / t.length);
			}
			let a = 0, o = t.get(p.WhiteLevel);
			return o && (a = e.values(o)[0] ?? 0), a ||= n, {
				black: r,
				white: a
			};
		}(t, r, l ? l[l.length - 1] : (1 << o) - 1);
		return {
			samples: c,
			options: {
				width: i,
				height: a,
				black: u,
				white: d,
				cfa: function(e, t) {
					let n = t.get(p.CFAPattern);
					if (n) {
						let t = e.values(n);
						if (t.length >= 4) return [
							t[0],
							t[1],
							t[2],
							t[3]
						];
					}
					return Q;
				}(t, r),
				wb: function(e) {
					for (let t of e.ifds) {
						let n = t.get(p.AsShotNeutral);
						if (!n) continue;
						let r = e.values(n);
						if (r.length >= 3 && r[0] && r[1] && r[2]) return [
							1 / r[0],
							1 / r[1],
							1 / r[2]
						];
					}
					return [
						1,
						1,
						1
					];
				}(t)
			}
		};
	}(e, t, n);
	return r ? {
		data: function(e, t) {
			return ne(function(e, t, n, r) {
				let i = new Float32Array(t * n * 3), a = (e, t) => r[(t & 1) * 2 + (e & 1)];
				for (let r = 0; r < n; r++) for (let o = 0; o < t; o++) {
					let s = r * t + o, c = a(o, r), l = [
						0,
						0,
						0
					], u = [
						0,
						0,
						0
					];
					for (let i = -1; i <= 1; i++) {
						let s = r + i;
						s < 0 ? s = 0 : s >= n && (s = n - 1);
						for (let n = -1; n <= 1; n++) {
							let r = o + n;
							r < 0 ? r = 0 : r >= t && (r = t - 1);
							let i = a(r, s);
							l[i] += e[s * t + r], u[i]++;
						}
					}
					let d = s * 3;
					i[d] = c === X.R ? e[s] : u[0] ? l[0] / u[0] : 0, i[d + 1] = c === X.G ? e[s] : u[1] ? l[1] / u[1] : 0, i[d + 2] = c === X.B ? e[s] : u[2] ? l[2] / u[2] : 0;
				}
				return i;
			}(function(e, t, n) {
				let r = new Float32Array(e.length), i = n - t, a = i > 0 ? 1 / i : 0;
				for (let n = 0; n < e.length; n++) {
					let i = (e[n] - t) * a;
					r[n] = i < 0 ? 0 : i;
				}
				return r;
			}(e, t.black, t.white), t.width, t.height, t.cfa), t.width, t.height, t.wb);
		}(r.samples, r.options),
		width: n.width,
		height: n.height,
		oriented: !1
	} : { rejected: "the image's data is short or too large" };
}
// src/read.ts
var ie = (e) => e instanceof Error ? e.message : String(e);
function ae(e) {
	try {
		return j(new v(e));
	} catch {
		return null;
	}
}
async function oe(e, t) {
	try {
		return ae(e) ? await N({
			buffer: e,
			...t ? { targetEdge: t } : {}
		}) : re(e);
	} catch (e) {
		return {
			rejected: ie(e),
			...e instanceof RangeError && /alloc|memory/i.test(e.message) ? { transient: !0 } : {}
		};
	}
}
// src/worker.ts
var $ = self;
$.onmessage = ({ data: { bytes: e, targetEdge: t } }) => {
	oe(e, t).then((e) => {
		"rejected" in e ? $.postMessage({
			ok: !1,
			...e
		}, []) : $.postMessage({
			ok: !0,
			frame: e
		}, [e.data.buffer]);
	});
};
