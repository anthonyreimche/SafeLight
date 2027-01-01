// src/version.ts
var e = "1.23.5", t = `libheif-${e}`, n = `${e}+1`, r = 3e4, i = 3, a = (e) => 6e4 + 2e3 * Math.ceil(e / (1 << 20)), o = class extends Error {
	constructor(e, t = {}) {
		super(e), Object.assign(this, t);
	}
}, 
// src/index.ts
s = "heif", c = [
	".heic",
	".heif",
	".hif"
];
function l(t) {
	return {
		id: s,
		label: `libheif ${e}`,
		version: n,
		extensions: c,
		concurrency: 2,
		async decode(e, n) {
			let { data: r, width: i, height: a, bitDepth: o } = await t.decode(await n.read(), n.signal);
			return {
				kind: "codes",
				data: r,
				width: i,
				height: a,
				channels: 3,
				bitDepth: o,
				oriented: !0
			};
		}
	};
}
var u = null;
function d(e) {
	let n = e.assetUrl(`dist/${t}/worker.js`), s = function(e) {
		let t = [], n = [], s = 0, c, l = !1, u = () => new o("its worker didn't start", { transient: !0 }), d = (e) => {
			let { job: n } = e;
			return clearTimeout(e.timer), e.job = null, t.splice(t.indexOf(e), 1), e.worker.terminate(), n;
		}, f = () => {
			try {
				let n = {
					worker: e(),
					job: null,
					timer: void 0
				};
				return n.worker.onmessage = (e) => {
					s = 0;
					let { job: t } = n;
					clearTimeout(n.timer), n.job = null, "trapped" in e.data && e.data.trapped && d(n), t?.settle(e.data), m();
				}, n.worker.onerror = (e) => {
					e.preventDefault(), t.includes(n) && (s++, d(n)?.settle(u()), m());
				}, t.push(n), n;
			} catch {
				return s++, null;
			}
		}, p = (e, t) => {
			e.job = t, e.timer = setTimeout(() => {
				d(e)?.settle(new o("no answer in time", { timedOut: !0 })), m();
			}, t.limit), e.worker.postMessage(t.bytes, [t.bytes]);
		};
		function m() {
			for (clearTimeout(c); n.length > 0;) {
				if (l || s >= i) {
					for (let e of n.splice(0)) e.settle(u());
					return;
				}
				let e = t.find((e) => !e.job) ?? (t.length < 2 ? f() : null);
				if (e) p(e, n.shift());
				else if (t.length > 0) return;
			}
			t.every((e) => !e.job) && (c = setTimeout(() => {
				for (let e of [...t]) d(e);
			}, r));
		}
		return {
			decode: (e, t) => new Promise((r, i) => {
				let s = {
					bytes: e,
					limit: a(e.byteLength),
					settle(e) {
						t.removeEventListener("abort", c), e instanceof o ? i(e) : e.ok ? r(e) : i(new o(e.reason, "tooLarge" in e && e.tooLarge ? { tooLarge: !0 } : {}));
					}
				}, c = () => {
					let e = n.indexOf(s);
					e >= 0 && n.splice(e, 1), i(new o("no longer needed", { transient: !0 }));
				};
				t.aborted ? c() : (t.addEventListener("abort", c, { once: !0 }), n.push(s), m());
			}),
			dispose() {
				l = !0, clearTimeout(c);
				for (let e of [...t]) d(e)?.settle(u());
				m();
			}
		};
	}(() => new Worker(n, { type: "module" }));
	u = () => s.dispose(), e.library.registerDecoder(l(s));
}
function f() {
	u?.(), u = null;
}
export { s as DECODER_ID, c as EXTENSIONS, d as activate, f as deactivate, l as heifDecoder };

//# sourceMappingURL=index.js.map