new Uint32Array((/* @__PURE__ */ new Float32Array(1)).buffer);
// src/tiff.ts
var e = {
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
}, t = {
	None: 1,
	Deflate: 8,
	DeflateLegacy: 32946,
	NikonNEF: 34713
}, n = {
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
}, r = 64, i = 16, a = class {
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
	collect(t, n, a) {
		let o = t;
		for (; o > 0 && !n.has(o) && a < 8;) {
			n.add(o);
			let t = this.base + o;
			if (t < 0 || t + 2 > this.view.byteLength) return;
			if (this.ifds.length >= r) throw Error(`More than ${r} TIFF IFDs`);
			let s = this.u16(t), c = /* @__PURE__ */ new Map(), l = t + 2;
			for (let e = 0; e < s && !(l + 12 > this.view.byteLength); e++) {
				let e = this.u16(l);
				c.set(e, {
					tag: e,
					type: this.u16(l + 2),
					count: this.u32(l + 4),
					valueOffset: l + 8
				}), l += 12;
			}
			this.ifds.push(c);
			let u = c.get(e.SubIFDs);
			if (u) {
				if (u.count > i) throw Error(`More than ${i} SubIFDs in one IFD`);
				for (let e of this.values(u)) this.collect(e, n, a + 1);
			}
			o = l + 4 <= this.view.byteLength ? this.u32(l) : 0;
		}
	}
	dataOffset(e) {
		return (n[e.type] ?? 1) * e.count <= 4 ? e.valueOffset : this.base + this.u32(e.valueOffset);
	}
	values(e, t = e.count) {
		let r = n[e.type] ?? 1, i = this.dataOffset(e), a = [], o = this.view, s = Math.min(e.count, t);
		for (let t = 0; t < s; t++) {
			let n = i + t * r;
			if (n + r > o.byteLength) break;
			switch (e.type) {
				case 1:
				case 7:
					a.push(o.getUint8(n));
					break;
				case 6:
					a.push(o.getInt8(n));
					break;
				case 3:
					a.push(this.u16(n));
					break;
				case 8:
					a.push(o.getInt16(n, this.le));
					break;
				case 4:
				case 13:
					a.push(this.u32(n));
					break;
				case 9:
					a.push(o.getInt32(n, this.le));
					break;
				case 5: {
					let e = this.u32(n), t = this.u32(n + 4);
					a.push(t === 0 ? 0 : e / t);
					break;
				}
				case 10: {
					let e = o.getInt32(n, this.le), t = o.getInt32(n + 4, this.le);
					a.push(t === 0 ? 0 : e / t);
					break;
				}
				case 11:
					a.push(o.getFloat32(n, this.le));
					break;
				case 12:
					a.push(o.getFloat64(n, this.le));
					break;
				default: a.push(o.getUint8(n));
			}
		}
		return a;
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
o = 3, s = 1, c = 0, l = {
	None: 1,
	Horizontal: 2,
	FloatingPoint: 3,
	HorizontalX2: 34892,
	HorizontalX4: 34893,
	FloatingPointX2: 34894,
	FloatingPointX4: 34895
}, u = /* @__PURE__ */ new Map([
	[l.None, 0],
	[l.Horizontal, 1],
	[l.HorizontalX2, 2],
	[l.HorizontalX4, 4]
]), d = /* @__PURE__ */ new Map([
	[l.None, 0],
	[l.FloatingPoint, 1],
	[l.FloatingPointX2, 2],
	[l.FloatingPointX4, 4]
]), f = /* @__PURE__ */ new Set([
	t.None,
	t.Deflate,
	t.DeflateLegacy
]), p = (e) => e !== void 0 && Number.isInteger(e) && e >= 1;
Float64Array.from({ length: 128 }, (e, t) => 2 ** (t - 63));
// src/pages.ts
var m = 65536, h = 128, g = class extends Error {
	page;
	constructor(e) {
		super(`page ${e} isn't read yet`), this.page = e;
	}
}, _ = class {
	file;
	byteLength;
	pages = /* @__PURE__ */ new Map();
	across = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	constructor(e) {
		this.file = e, this.byteLength = e.size;
	}
	get count() {
		return this.pages.size;
	}
	async load(e) {
		let t = e * m;
		this.pages.set(e, new DataView(await this.file.slice(t, t + m).arrayBuffer()));
	}
	page(e) {
		let t = Math.floor(e / m), n = this.pages.get(t);
		if (!n) throw new g(t);
		return n;
	}
	find(e, t) {
		if (e < 0 || e + t > this.byteLength) throw RangeError("Offset is outside the bounds of the file");
		let n = e % m;
		if (n + t <= 65536) return [this.page(e), n];
		for (let n = 0; n < t; n++) this.across.setUint8(n, this.page(e + n).getUint8((e + n) % m));
		return [this.across, 0];
	}
	getUint8(e) {
		let [t, n] = this.find(e, 1);
		return t.getUint8(n);
	}
	getInt8(e) {
		let [t, n] = this.find(e, 1);
		return t.getInt8(n);
	}
	getUint16(e, t) {
		let [n, r] = this.find(e, 2);
		return n.getUint16(r, t);
	}
	getInt16(e, t) {
		let [n, r] = this.find(e, 2);
		return n.getInt16(r, t);
	}
	getUint32(e, t) {
		let [n, r] = this.find(e, 4);
		return n.getUint32(r, t);
	}
	getInt32(e, t) {
		let [n, r] = this.find(e, 4);
		return n.getInt32(r, t);
	}
	getFloat32(e, t) {
		let [n, r] = this.find(e, 4);
		return n.getFloat32(r, t);
	}
	getFloat64(e, t) {
		let [n, r] = this.find(e, 8);
		return n.getFloat64(r, t);
	}
};
async function v(e, t, n) {
	let r = new _(e);
	for (; r.count < h && !n?.aborted;) try {
		return t(r);
	} catch (e) {
		if (!(e instanceof g)) return null;
		await r.load(e.page);
	}
	return null;
}
// src/version.ts
var y = "worker-1.0.0.js", b = 3e4, x = 3, S = (e) => 6e4 + 2e3 * Math.ceil(e / (1 << 20)), C = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, w = ({ transient: e, tooLarge: t }) => ({
	...e ? {
		transient: !0,
		outOfMemory: !0
	} : {},
	...t ? { tooLarge: !0 } : {}
});
function T(e, t = 2) {
	let n = [], r = [], i = 0, a, o = !1, s = () => new C("its worker didn't start", { transient: !0 }), c = (e) => {
		let { job: t } = e;
		return clearTimeout(e.timer), e.job = null, n.splice(n.indexOf(e), 1), e.worker.terminate(), t;
	}, l = () => {
		try {
			let t = {
				worker: e(),
				job: null,
				timer: void 0
			};
			return t.worker.onmessage = (e) => {
				i = 0;
				let { job: n } = t;
				clearTimeout(t.timer), t.job = null, n?.settle(e.data), d();
			}, t.worker.onerror = (e) => {
				e.preventDefault(), n.includes(t) && (i++, c(t)?.settle(s()), d());
			}, n.push(t), t;
		} catch {
			return i++, null;
		}
	}, u = (e, t) => {
		e.job = t, e.timer = setTimeout(() => {
			c(e)?.settle(new C("no answer in time", { timedOut: !0 })), d();
		}, t.limit), e.worker.postMessage(t.work, [t.work.bytes]);
	};
	function d() {
		for (clearTimeout(a); r.length > 0;) {
			if (o || i >= x) {
				for (let e of r.splice(0)) e.settle(s());
				return;
			}
			let e = n.find((e) => !e.job) ?? (n.length < t ? l() : null);
			if (e) u(e, r.shift());
			else if (n.length > 0) return;
		}
		n.every((e) => !e.job) && (a = setTimeout(() => {
			for (let e of [...n]) c(e);
		}, b));
	}
	return {
		decode: (e, t, n) => new Promise((i, a) => {
			let o = {
				work: {
					bytes: e,
					...t === void 0 ? {} : { targetEdge: t }
				},
				limit: S(e.byteLength),
				settle(e) {
					n.removeEventListener("abort", s), e instanceof C ? a(e) : e.ok ? i(e.frame) : a(new C(e.rejected, w(e)));
				}
			}, s = () => {
				let e = r.indexOf(o);
				e >= 0 && r.splice(e, 1), a(new C("no longer needed", { transient: !0 }));
			};
			n.aborted ? s() : (n.addEventListener("abort", s, { once: !0 }), r.push(o), d());
		}),
		dispose() {
			o = !0, clearTimeout(a);
			for (let e of [...n]) c(e)?.settle(s());
			d();
		}
	};
}
// src/index.ts
var E = "dng-float", D = "dng", O = [".dng"], k = async (n, r) => await v(n, (n) => function(n) {
	let r = function(n) {
		let r = null;
		for (let t of n.ifds) {
			if (n.first(t.get(e.PhotometricInterpretation)) !== 34892 || (n.first(t.get(e.NewSubFileType)) ?? c) !== c) continue;
			let i = n.first(t.get(e.ImageWidth)), a = n.first(t.get(e.ImageLength));
			p(i) && p(a) && (!r || i * a > r.width * r.height) && (r = {
				ifd: t,
				width: i,
				height: a
			});
		}
		if (!r) return null;
		let { ifd: i, width: a, height: m } = r, h = (e) => n.first(i.get(e)), g = h(e.SamplesPerPixel) ?? 1, _ = h(e.BitsPerSample) ?? 1, v = h(e.SampleFormat) === o, y = h(e.Compression) ?? t.None, b = h(e.Predictor) ?? l.None, x = (v ? d : u).get(b);
		if (g !== 1 && g !== 3) return `${g} samples a pixel`;
		if (!(v ? [
			16,
			24,
			32
		] : [
			8,
			16,
			32
		]).includes(_)) return `${_}-bit ${v ? "floating-point" : "integer"} samples`;
		if (!f.has(y)) return `compression ${y}`;
		if (x === void 0) return `predictor ${b}`;
		if ((h(e.PlanarConfiguration) ?? s) !== s) return "planar samples";
		let S = i.has(e.TileOffsets), C = S ? h(e.TileWidth) : a, w = S ? h(e.TileLength) : Math.min(m, h(e.RowsPerStrip) ?? m);
		if (!p(C) || !p(w)) return "no tile or strip size";
		let T = Math.ceil(a / C), E = T * Math.ceil(m / w), D = i.get(S ? e.TileOffsets : e.StripOffsets), O = i.get(S ? e.TileByteCounts : e.StripByteCounts);
		return !D || !O || D.count < E || O.count < E ? `fewer ${S ? "tiles" : "strips"} than the image needs` : {
			ifd: i,
			width: a,
			height: m,
			samples: g,
			bytesPerSample: _ / 8,
			float: v,
			compressed: y !== t.None,
			predictorStep: x,
			chunkWidth: C,
			chunkHeight: w,
			across: T,
			offsets: n.values(D, E),
			counts: n.values(O, E)
		};
	}(n);
	return r === null || typeof r == "string" ? null : r.float ? "float" : "integer";
}(new a(n)), r) === "float";
function A(e) {
	let t = {
		label: "DNG Decoder",
		version: "1",
		extensions: O,
		concurrency: 2,
		async decode(t, { read: n, signal: r, targetEdge: i, fullSize: a }) {
			return {
				kind: "linear",
				...await e.decode(await n(), a ? void 0 : i, r)
			};
		}
	};
	return [{
		...t,
		id: E,
		accepts: (e, { signal: t }) => k(e, t)
	}, {
		...t,
		id: "dng"
	}];
}
var j = null;
function M(e) {
	let t = e.assetUrl(`dist/${y}`), n = T(() => new Worker(t, { type: "module" }));
	j = () => n.dispose();
	for (let t of A(n)) e.library.registerDecoder(t);
}
function N() {
	j?.(), j = null;
}
export { O as EXTENSIONS, D as FALLBACK_ID, E as LEADING_ID, M as activate, N as deactivate, A as dngDecoders };

//# sourceMappingURL=index.js.map