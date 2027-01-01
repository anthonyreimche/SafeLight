// src/workers.ts
var e = (e) => Math.max(2, Math.min(6, Math.floor((e ?? 4) / 2))), t = 3e4, n = 3, r = (e) => 6e4 + 2e3 * Math.ceil(e / (1 << 20)), i = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, 
// src/index.ts
a = "tiff", o = [".tif", ".tiff"];
function s(e, t) {
	return {
		id: a,
		label: "TIFF Decoder",
		version: "1",
		extensions: o,
		concurrency: t,
		async decode(t, { read: n, signal: r, eightBit: i, targetEdge: a }) {
			let o = {
				...i ? { eightBit: i } : {},
				...a === void 0 ? {} : { minLongEdge: a }
			};
			return {
				kind: "codes",
				...await e.decode(await n(), o, r),
				oriented: !1
			};
		}
	};
}
var c = null;
function l(a) {
	let o = a.assetUrl("dist/worker-1.0.0.js"), l = e(globalThis.navigator?.hardwareConcurrency), u = function(e, a) {
		let o = [], s = [], c = 0, l, u = !1, d = () => new i("its worker didn't start", { transient: !0 }), f = (e) => {
			let { job: t } = e;
			return clearTimeout(e.timer), e.job = null, o.splice(o.indexOf(e), 1), e.worker.terminate(), t;
		}, p = () => {
			try {
				let t = {
					worker: e(),
					job: null,
					timer: void 0
				};
				return t.worker.onmessage = (e) => {
					c = 0;
					let { job: n } = t;
					clearTimeout(t.timer), t.job = null, n?.settle(e.data), h();
				}, t.worker.onerror = (e) => {
					e.preventDefault(), o.includes(t) && (c++, f(t)?.settle(d()), h());
				}, o.push(t), t;
			} catch {
				return c++, null;
			}
		}, m = (e, t) => {
			e.job = t, e.timer = setTimeout(() => {
				f(e)?.settle(new i("no answer in time", { timedOut: !0 })), h();
			}, t.limit), e.worker.postMessage(t.work, [t.work.bytes]);
		};
		function h() {
			for (clearTimeout(l); s.length > 0;) {
				if (u || c >= n) {
					for (let e of s.splice(0)) e.settle(d());
					return;
				}
				let e = o.find((e) => !e.job) ?? (o.length < a ? p() : null);
				if (e) m(e, s.shift());
				else if (o.length > 0) return;
			}
			o.every((e) => !e.job) && (l = setTimeout(() => {
				for (let e of [...o]) f(e);
			}, t));
		}
		return {
			decode: (e, t, n) => new Promise((a, o) => {
				let c = {
					work: {
						bytes: e,
						request: t
					},
					limit: r(e.byteLength),
					settle(e) {
						n.removeEventListener("abort", l), e instanceof i ? o(e) : e.ok ? a(e.image) : o(new i(e.reason, e.outOfMemory ? {
							transient: !0,
							outOfMemory: !0
						} : {}));
					}
				}, l = () => {
					let e = s.indexOf(c);
					e >= 0 && s.splice(e, 1), o(new i("no longer needed", { transient: !0 }));
				};
				n.aborted ? l() : (n.addEventListener("abort", l, { once: !0 }), s.push(c), h());
			}),
			dispose() {
				u = !0, clearTimeout(l);
				for (let e of [...o]) f(e)?.settle(d());
				h();
			}
		};
	}(() => new Worker(o, { type: "module" }), l);
	c = () => u.dispose(), a.library.registerDecoder(s(u, l));
}
function u() {
	c?.(), c = null;
}
export { a as DECODER_ID, o as EXTENSIONS, l as activate, u as deactivate, s as tiffDecoder };

//# sourceMappingURL=index.js.map