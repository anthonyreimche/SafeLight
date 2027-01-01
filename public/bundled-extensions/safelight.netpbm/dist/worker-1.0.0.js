function e(e) {
	return e === 32 || e === 9 || e === 10 || e === 13 || e === 11 || e === 12;
}
function t(t, n) {
	let r = n;
	for (;;) {
		if (r >= t.length) return {
			token: "",
			pos: r
		};
		let n = t[r];
		if (e(n)) r++;
		else if (n === 35) for (; r < t.length && t[r] !== 10;) r++;
		else break;
	}
	let i = "";
	for (; r < t.length && !e(t[r]) && t[r] !== 35;) i += String.fromCharCode(t[r]), r++;
	return {
		token: i,
		pos: r
	};
}
function n(t, n) {
	let r = n;
	for (;;) {
		if (r >= t.length) return {
			bit: "",
			pos: r
		};
		let n = t[r];
		if (e(n)) r++;
		else if (n === 35) for (; r < t.length && t[r] !== 10;) r++;
		else break;
	}
	let i = t[r];
	return i !== 48 && i !== 49 ? {
		bit: "",
		pos: r
	} : {
		bit: String.fromCharCode(i),
		pos: r + 1
	};
}
var r = (e) => e === 3 || e === 6, i = (e) => e >= 4, a = (e, t) => t + (e[t] === 13 && e[t + 1] === 10 ? 2 : 1);
function o(e, n = !1) {
	let o = new Uint8Array(e), c = function(e) {
		if (e.length < 2 || e[0] !== 80) return null;
		let n = t(e, 0);
		if (!/^P[1-6]$/.test(n.token)) return null;
		let r = Number(n.token[1]), i = n.pos, a = t(e, i);
		i = a.pos;
		let o = t(e, i);
		i = o.pos;
		let s = Number(a.token), c = Number(o.token);
		if (!Number.isInteger(s) || !Number.isInteger(c) || s <= 0 || c <= 0) return null;
		let l = 1;
		if (r !== 1 && r !== 4) {
			let n = t(e, i);
			if (i = n.pos, l = Number(n.token), !Number.isInteger(l) || l < 1 || l > 65535) return null;
		}
		return {
			type: r,
			width: s,
			height: c,
			maxval: l,
			end: i
		};
	}(o);
	return !c || c.width * c.height > 268435456 ? null : c.maxval > 255 && !n ? function(e, n) {
		let { type: o, width: s, height: c, maxval: l } = n, u = r(o) ? 3 : 1, d = s * c * u, f = 65535 / l, p = i(o) ? a(e, n.end) : n.end;
		if (i(o) && p + d * 2 > e.length) return null;
		let m = new Uint16Array(d);
		for (let n = 0; n < d; n++) {
			let r;
			if (i(o)) r = e[p] << 8 | e[p + 1], p += 2;
			else {
				let n = t(e, p);
				if (r = Number(n.token), n.token === "" || !Number.isInteger(r)) return null;
				p = n.pos;
			}
			m[n] = Math.min(65535, Math.round(r * f));
		}
		return {
			data: m,
			width: s,
			height: c,
			channels: u,
			bitDepth: 16
		};
	}(o, c) : s(o, c);
}
function s(e, { type: o, width: s, height: c, maxval: l, end: u }) {
	let d = r(o) ? 3 : 1, f = u, p = new Uint8ClampedArray(s * c * 4), m = (e) => Math.round(e / l * 255), h = l > 255;
	if (i(o)) {
		let t = a(e, f);
		if (o === 4) {
			let n = Math.ceil(s / 8);
			for (let r = 0; r < c; r++) for (let i = 0; i < s; i++) {
				let a = e[t + r * n + (i >> 3)];
				if (a === void 0) return null;
				let o = a >> 7 - (i & 7) & 1 ? 0 : 255, c = (r * s + i) * 4;
				p[c] = p[c + 1] = p[c + 2] = o, p[c + 3] = 255;
			}
		} else {
			let n = h ? 2 : 1, r = () => {
				let r = h ? e[t] << 8 | e[t + 1] : e[t];
				return t += n, r;
			}, i = s * c * d * n;
			if (t + i > e.length) return null;
			for (let e = 0; e < s * c; e++) {
				let t = e * 4;
				if (d === 1) {
					let e = m(r());
					p[t] = p[t + 1] = p[t + 2] = e;
				} else p[t] = m(r()), p[t + 1] = m(r()), p[t + 2] = m(r());
				p[t + 3] = 255;
			}
		}
	} else for (let r = 0; r < s * c; r++) {
		let i = r * 4;
		if (o === 1) {
			let t = n(e, f);
			if (f = t.pos, t.bit === "") return null;
			let r = t.bit === "1" ? 0 : 255;
			p[i] = p[i + 1] = p[i + 2] = r;
		} else if (d === 1) {
			let n = t(e, f);
			f = n.pos;
			let r = Number(n.token);
			if (n.token === "" || !Number.isInteger(r)) return null;
			let a = m(r);
			p[i] = p[i + 1] = p[i + 2] = a;
		} else for (let n = 0; n < 3; n++) {
			let r = t(e, f);
			f = r.pos;
			let a = Number(r.token);
			if (r.token === "" || !Number.isInteger(a)) return null;
			p[i + n] = m(a);
		}
		p[i + 3] = 255;
	}
	return {
		data: p,
		width: s,
		height: c,
		channels: 4,
		bitDepth: 8
	};
}
// src/worker.ts
var c = self;
c.onmessage = ({ data: { bytes: e, eightBit: t } }) => {
	try {
		let n = o(e, t);
		n ? c.postMessage({
			ok: !0,
			image: n
		}, [n.data.buffer]) : c.postMessage({
			ok: !1,
			reason: "the file isn't a whole Netpbm image"
		}, []);
	} catch (e) {
		c.postMessage({
			ok: !1,
			reason: e instanceof Error ? e.message : String(e),
			outOfMemory: !0
		}, []);
	}
};
