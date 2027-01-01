// \0rolldown/runtime.js
var o = Object.create, c = Object.defineProperty, E = Object.getOwnPropertyDescriptor, D = Object.getOwnPropertyNames, i = Object.getPrototypeOf, a = Object.prototype.hasOwnProperty, e = (e, t) => () => (t || (e((t = { exports: {} }).exports, t, t.exports), e = null), t.exports), s = (e, t, n, r) => {
	if (t && typeof t == "object" || typeof t == "function") for (let i of D(t)) !a.call(e, i) && i !== n && (r = E(t, i), c(e, i, {
		get: r && r.get && !r.configurable ? r.get : () => t[i],
		enumerable: !r || r.enumerable
	}));
	return e;
}, t = (e, t, n) => (n = e == null ? {} : o(i(e)), s(t || !e || !e.__esModule || !a.call(e, "default") ? c(n, "default", {
	value: e,
	enumerable: !0
}) : n, e)), l = /* @__PURE__ */ ((e) => typeof require < "u" ? require : typeof Proxy < "u" ? new Proxy(e, { get: (e, t) => (typeof require < "u" ? require : e)[t] }) : e)(function(e) {
	if (typeof require < "u") return require.apply(this, arguments);
	throw Error("Calling `require` for \"" + e + "\" in an environment that doesn't expose the `require` function. See https://rolldown.rs/in-depth/bundling-cjs#require-external-modules for more details.");
}), 
// node_modules/pako/lib/utils/common.js
u = /* @__PURE__ */ e(((e) => {
	var t = typeof Uint8Array < "u" && typeof Uint16Array < "u" && typeof Int32Array < "u";
	function n(e, t) {
		return Object.prototype.hasOwnProperty.call(e, t);
	}
	e.assign = function(e) {
		for (var t = Array.prototype.slice.call(arguments, 1); t.length;) {
			var r = t.shift();
			if (r) {
				if (typeof r != "object") throw TypeError(r + "must be non-object");
				for (var i in r) n(r, i) && (e[i] = r[i]);
			}
		}
		return e;
	}, e.shrinkBuf = function(e, t) {
		return e.length === t ? e : e.subarray ? e.subarray(0, t) : (e.length = t, e);
	};
	var r = {
		arraySet: function(e, t, n, r, i) {
			if (t.subarray && e.subarray) e.set(t.subarray(n, n + r), i);
			else for (var a = 0; a < r; a++) e[i + a] = t[n + a];
		},
		flattenChunks: function(e) {
			var t, n, r = 0, i, a, o;
			for (t = 0, n = e.length; t < n; t++) r += e[t].length;
			for (o = new Uint8Array(r), t = i = 0, n = e.length; t < n; t++) a = e[t], o.set(a, i), i += a.length;
			return o;
		}
	}, i = {
		arraySet: function(e, t, n, r, i) {
			for (var a = 0; a < r; a++) e[i + a] = t[n + a];
		},
		flattenChunks: function(e) {
			return [].concat.apply([], e);
		}
	};
	e.setTyped = function(t) {
		t ? (e.Buf8 = Uint8Array, e.Buf16 = Uint16Array, e.Buf32 = Int32Array, e.assign(e, r)) : (e.Buf8 = Array, e.Buf16 = Array, e.Buf32 = Array, e.assign(e, i));
	}, e.setTyped(t);
})), 
// node_modules/pako/lib/zlib/trees.js
d = /* @__PURE__ */ e(((e) => {
	var t = u();
	function n(e) {
		for (var t = e.length; --t >= 0;) e[t] = 0;
	}
	var r = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		2,
		2,
		2,
		2,
		3,
		3,
		3,
		3,
		4,
		4,
		4,
		4,
		5,
		5,
		5,
		5,
		0
	], i = [
		0,
		0,
		0,
		0,
		1,
		1,
		2,
		2,
		3,
		3,
		4,
		4,
		5,
		5,
		6,
		6,
		7,
		7,
		8,
		8,
		9,
		9,
		10,
		10,
		11,
		11,
		12,
		12,
		13,
		13
	], a = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		2,
		3,
		7
	], o = [
		16,
		17,
		18,
		0,
		8,
		7,
		9,
		6,
		10,
		5,
		11,
		4,
		12,
		3,
		13,
		2,
		14,
		1,
		15
	], s = Array(576);
	n(s);
	var c = Array(60);
	n(c);
	var l = Array(512);
	n(l);
	var d = Array(256);
	n(d);
	var f = Array(29);
	n(f);
	var p = Array(30);
	n(p);
	function m(e, t, n, r, i) {
		this.static_tree = e, this.extra_bits = t, this.extra_base = n, this.elems = r, this.max_length = i, this.has_stree = e && e.length;
	}
	var h, g, _;
	function v(e, t) {
		this.dyn_tree = e, this.max_code = 0, this.stat_desc = t;
	}
	function y(e) {
		return e < 256 ? l[e] : l[256 + (e >>> 7)];
	}
	function b(e, t) {
		e.pending_buf[e.pending++] = t & 255, e.pending_buf[e.pending++] = t >>> 8 & 255;
	}
	function x(e, t, n) {
		e.bi_valid > 16 - n ? (e.bi_buf |= t << e.bi_valid & 65535, b(e, e.bi_buf), e.bi_buf = t >> 16 - e.bi_valid, e.bi_valid += n - 16) : (e.bi_buf |= t << e.bi_valid & 65535, e.bi_valid += n);
	}
	function S(e, t, n) {
		x(e, n[t * 2], n[t * 2 + 1]);
	}
	function C(e, t) {
		var n = 0;
		do
			n |= e & 1, e >>>= 1, n <<= 1;
		while (--t > 0);
		return n >>> 1;
	}
	function w(e, t, n) {
		for (var r = Array(16), i = 0, a = 1, o; a <= 15; a++) r[a] = i = i + n[a - 1] << 1;
		for (o = 0; o <= t; o++) {
			var s = e[o * 2 + 1];
			s !== 0 && (e[o * 2] = C(r[s]++, s));
		}
	}
	function T(e) {
		for (var t = 0; t < 286; t++) e.dyn_ltree[t * 2] = 0;
		for (t = 0; t < 30; t++) e.dyn_dtree[t * 2] = 0;
		for (t = 0; t < 19; t++) e.bl_tree[t * 2] = 0;
		e.dyn_ltree[512] = 1, e.opt_len = e.static_len = 0, e.last_lit = e.matches = 0;
	}
	function E(e) {
		e.bi_valid > 8 ? b(e, e.bi_buf) : e.bi_valid > 0 && (e.pending_buf[e.pending++] = e.bi_buf), e.bi_buf = 0, e.bi_valid = 0;
	}
	function D(e, t, n, r) {
		var i = t * 2, a = n * 2;
		return e[i] < e[a] || e[i] === e[a] && r[t] <= r[n];
	}
	function O(e, t, n) {
		for (var r = e.heap[n], i = n << 1; i <= e.heap_len && (i < e.heap_len && D(t, e.heap[i + 1], e.heap[i], e.depth) && i++, !D(t, r, e.heap[i], e.depth));) e.heap[n] = e.heap[i], n = i, i <<= 1;
		e.heap[n] = r;
	}
	function k(e, t, n) {
		var a, o, s = 0, c, l;
		if (e.last_lit !== 0) do
			a = e.pending_buf[e.d_buf + s * 2] << 8 | e.pending_buf[e.d_buf + s * 2 + 1], o = e.pending_buf[e.l_buf + s], s++, a === 0 ? S(e, o, t) : (c = d[o], S(e, c + 256 + 1, t), (l = r[c]) !== 0 && (o -= f[c], x(e, o, l)), a--, c = y(a), S(e, c, n), (l = i[c]) !== 0 && (a -= p[c], x(e, a, l)));
		while (s < e.last_lit);
		S(e, 256, t);
	}
	function A(e, t) {
		var n = t.dyn_tree, r = t.stat_desc.static_tree, i = t.stat_desc.has_stree, a = t.stat_desc.elems, o, s, c = -1, l;
		for (e.heap_len = 0, e.heap_max = 573, o = 0; o < a; o++) n[o * 2] === 0 ? n[o * 2 + 1] = 0 : (e.heap[++e.heap_len] = c = o, e.depth[o] = 0);
		for (; e.heap_len < 2;) l = e.heap[++e.heap_len] = c < 2 ? ++c : 0, n[l * 2] = 1, e.depth[l] = 0, e.opt_len--, i && (e.static_len -= r[l * 2 + 1]);
		for (t.max_code = c, o = e.heap_len >> 1; o >= 1; o--) O(e, n, o);
		l = a;
		do
			o = e.heap[1], e.heap[1] = e.heap[e.heap_len--], O(e, n, 1), s = e.heap[1], e.heap[--e.heap_max] = o, e.heap[--e.heap_max] = s, n[l * 2] = n[o * 2] + n[s * 2], e.depth[l] = (e.depth[o] >= e.depth[s] ? e.depth[o] : e.depth[s]) + 1, n[o * 2 + 1] = n[s * 2 + 1] = l, e.heap[1] = l++, O(e, n, 1);
		while (e.heap_len >= 2);
		e.heap[--e.heap_max] = e.heap[1], function(e, t) {
			var n = t.dyn_tree, r = t.max_code, i = t.stat_desc.static_tree, a = t.stat_desc.has_stree, o = t.stat_desc.extra_bits, s = t.stat_desc.extra_base, c = t.stat_desc.max_length, l, u, d, f, p, m, h = 0;
			for (f = 0; f <= 15; f++) e.bl_count[f] = 0;
			for (n[e.heap[e.heap_max] * 2 + 1] = 0, l = e.heap_max + 1; l < 573; l++) u = e.heap[l], (f = n[n[u * 2 + 1] * 2 + 1] + 1) > c && (f = c, h++), n[u * 2 + 1] = f, u > r || (e.bl_count[f]++, p = 0, u >= s && (p = o[u - s]), m = n[u * 2], e.opt_len += m * (f + p), a && (e.static_len += m * (i[u * 2 + 1] + p)));
			if (h !== 0) {
				do {
					for (f = c - 1; e.bl_count[f] === 0;) f--;
					e.bl_count[f]--, e.bl_count[f + 1] += 2, e.bl_count[c]--, h -= 2;
				} while (h > 0);
				for (f = c; f !== 0; f--) for (u = e.bl_count[f]; u !== 0;) (d = e.heap[--l]) > r || (n[d * 2 + 1] !== f && (e.opt_len += (f - n[d * 2 + 1]) * n[d * 2], n[d * 2 + 1] = f), u--);
			}
		}(e, t), w(n, c, e.bl_count);
	}
	function j(e, t, n) {
		var r, i = -1, a, o = t[1], s = 0, c = 7, l = 4;
		for (o === 0 && (c = 138, l = 3), t[(n + 1) * 2 + 1] = 65535, r = 0; r <= n; r++) a = o, o = t[(r + 1) * 2 + 1], ++s < c && a === o || (s < l ? e.bl_tree[a * 2] += s : a === 0 ? s <= 10 ? e.bl_tree[34]++ : e.bl_tree[36]++ : (a !== i && e.bl_tree[a * 2]++, e.bl_tree[32]++), s = 0, i = a, o === 0 ? (c = 138, l = 3) : a === o ? (c = 6, l = 3) : (c = 7, l = 4));
	}
	function M(e, t, n) {
		var r, i = -1, a, o = t[1], s = 0, c = 7, l = 4;
		for (o === 0 && (c = 138, l = 3), r = 0; r <= n; r++) if (a = o, o = t[(r + 1) * 2 + 1], !(++s < c && a === o)) {
			if (s < l) do
				S(e, a, e.bl_tree);
			while (--s !== 0);
			else a === 0 ? s <= 10 ? (S(e, 17, e.bl_tree), x(e, s - 3, 3)) : (S(e, 18, e.bl_tree), x(e, s - 11, 7)) : (a !== i && (S(e, a, e.bl_tree), s--), S(e, 16, e.bl_tree), x(e, s - 3, 2));
			s = 0, i = a, o === 0 ? (c = 138, l = 3) : a === o ? (c = 6, l = 3) : (c = 7, l = 4);
		}
	}
	var N = !1;
	function P(e, n, r, i) {
		x(e, +!!i, 3), function(e, n, r, i) {
			E(e), b(e, r), b(e, ~r), t.arraySet(e.pending_buf, e.window, n, r, e.pending), e.pending += r;
		}(e, n, r, !0);
	}
	e._tr_init = function(e) {
		N ||= (function() {
			var e, t, n, o, u, v = Array(16);
			for (o = n = 0; o < 28; o++) for (f[o] = n, e = 0; e < 1 << r[o]; e++) d[n++] = o;
			for (d[n - 1] = o, o = u = 0; o < 16; o++) for (p[o] = u, e = 0; e < 1 << i[o]; e++) l[u++] = o;
			for (u >>= 7; o < 30; o++) for (p[o] = u << 7, e = 0; e < 1 << i[o] - 7; e++) l[256 + u++] = o;
			for (t = 0; t <= 15; t++) v[t] = 0;
			for (e = 0; e <= 143;) s[e * 2 + 1] = 8, e++, v[8]++;
			for (; e <= 255;) s[e * 2 + 1] = 9, e++, v[9]++;
			for (; e <= 279;) s[e * 2 + 1] = 7, e++, v[7]++;
			for (; e <= 287;) s[e * 2 + 1] = 8, e++, v[8]++;
			for (w(s, 287, v), e = 0; e < 30; e++) c[e * 2 + 1] = 5, c[e * 2] = C(e, 5);
			h = new m(s, r, 257, 286, 15), g = new m(c, i, 0, 30, 15), _ = new m([], a, 0, 19, 7);
		}(), !0), e.l_desc = new v(e.dyn_ltree, h), e.d_desc = new v(e.dyn_dtree, g), e.bl_desc = new v(e.bl_tree, _), e.bi_buf = 0, e.bi_valid = 0, T(e);
	}, e._tr_stored_block = P, e._tr_flush_block = function(e, t, n, r) {
		var i, a, l = 0;
		e.level > 0 ? (e.strm.data_type === 2 && (e.strm.data_type = function(e) {
			for (var t = 0xf3ffc07f, n = 0; n <= 31; n++, t >>>= 1) if (t & 1 && e.dyn_ltree[n * 2] !== 0) return 0;
			if (e.dyn_ltree[18] !== 0 || e.dyn_ltree[20] !== 0 || e.dyn_ltree[26] !== 0) return 1;
			for (n = 32; n < 256; n++) if (e.dyn_ltree[n * 2] !== 0) return 1;
			return 0;
		}(e)), A(e, e.l_desc), A(e, e.d_desc), l = function(e) {
			var t;
			for (j(e, e.dyn_ltree, e.l_desc.max_code), j(e, e.dyn_dtree, e.d_desc.max_code), A(e, e.bl_desc), t = 18; t >= 3 && e.bl_tree[o[t] * 2 + 1] === 0; t--);
			return e.opt_len += 3 * (t + 1) + 5 + 5 + 4, t;
		}(e), i = e.opt_len + 3 + 7 >>> 3, (a = e.static_len + 3 + 7 >>> 3) <= i && (i = a)) : i = a = n + 5, n + 4 <= i && t !== -1 ? P(e, t, n, r) : e.strategy === 4 || a === i ? (x(e, 2 + +!!r, 3), k(e, s, c)) : (x(e, 4 + +!!r, 3), function(e, t, n, r) {
			var i;
			for (x(e, t - 257, 5), x(e, n - 1, 5), x(e, r - 4, 4), i = 0; i < r; i++) x(e, e.bl_tree[o[i] * 2 + 1], 3);
			M(e, e.dyn_ltree, t - 1), M(e, e.dyn_dtree, n - 1);
		}(e, e.l_desc.max_code + 1, e.d_desc.max_code + 1, l + 1), k(e, e.dyn_ltree, e.dyn_dtree)), T(e), r && E(e);
	}, e._tr_tally = function(e, t, n) {
		return e.pending_buf[e.d_buf + e.last_lit * 2] = t >>> 8 & 255, e.pending_buf[e.d_buf + e.last_lit * 2 + 1] = t & 255, e.pending_buf[e.l_buf + e.last_lit] = n & 255, e.last_lit++, t === 0 ? e.dyn_ltree[n * 2]++ : (e.matches++, t--, e.dyn_ltree[(d[n] + 256 + 1) * 2]++, e.dyn_dtree[y(t) * 2]++), e.last_lit === e.lit_bufsize - 1;
	}, e._tr_align = function(e) {
		x(e, 2, 3), S(e, 256, s), function(e) {
			e.bi_valid === 16 ? (b(e, e.bi_buf), e.bi_buf = 0, e.bi_valid = 0) : e.bi_valid >= 8 && (e.pending_buf[e.pending++] = e.bi_buf & 255, e.bi_buf >>= 8, e.bi_valid -= 8);
		}(e);
	};
})), 
// node_modules/pako/lib/zlib/adler32.js
f = /* @__PURE__ */ e(((e, t) => {
	t.exports = function(e, t, n, r) {
		for (var i = e & 65535, a = e >>> 16 & 65535, o = 0; n !== 0;) {
			o = n > 2e3 ? 2e3 : n, n -= o;
			do
				i = i + t[r++] | 0, a = a + i | 0;
			while (--o);
			i %= 65521, a %= 65521;
		}
		return i | a << 16;
	};
})), 
// node_modules/pako/lib/zlib/crc32.js
p = /* @__PURE__ */ e(((e, t) => {
	var n = function() {
		for (var e, t = [], n = 0; n < 256; n++) {
			e = n;
			for (var r = 0; r < 8; r++) e = e & 1 ? 0xedb88320 ^ e >>> 1 : e >>> 1;
			t[n] = e;
		}
		return t;
	}();
	t.exports = function(e, t, r, i) {
		var a = n, o = i + r;
		e ^= -1;
		for (var s = i; s < o; s++) e = e >>> 8 ^ a[(e ^ t[s]) & 255];
		return e ^ -1;
	};
})), 
// node_modules/pako/lib/zlib/messages.js
m = /* @__PURE__ */ e(((e, t) => {
	t.exports = {
		2: "need dictionary",
		1: "stream end",
		0: "",
		"-1": "file error",
		"-2": "stream error",
		"-3": "data error",
		"-4": "insufficient memory",
		"-5": "buffer error",
		"-6": "incompatible version"
	};
})), 
// node_modules/pako/lib/zlib/deflate.js
h = /* @__PURE__ */ e(((e) => {
	var t = u(), n = d(), r = f(), i = p(), a = m();
	function o(e, t) {
		return e.msg = a[t], t;
	}
	function s(e) {
		return (e << 1) - (e > 4 ? 9 : 0);
	}
	function c(e) {
		for (var t = e.length; --t >= 0;) e[t] = 0;
	}
	function l(e) {
		var n = e.state, r = n.pending;
		r > e.avail_out && (r = e.avail_out), r !== 0 && (t.arraySet(e.output, n.pending_buf, n.pending_out, r, e.next_out), e.next_out += r, n.pending_out += r, e.total_out += r, e.avail_out -= r, n.pending -= r, n.pending === 0 && (n.pending_out = 0));
	}
	function h(e, t) {
		n._tr_flush_block(e, e.block_start >= 0 ? e.block_start : -1, e.strstart - e.block_start, t), e.block_start = e.strstart, l(e.strm);
	}
	function g(e, t) {
		e.pending_buf[e.pending++] = t;
	}
	function _(e, t) {
		e.pending_buf[e.pending++] = t >>> 8 & 255, e.pending_buf[e.pending++] = t & 255;
	}
	function v(e, n, a, o) {
		var s = e.avail_in;
		return s > o && (s = o), s === 0 ? 0 : (e.avail_in -= s, t.arraySet(n, e.input, e.next_in, s, a), e.state.wrap === 1 ? e.adler = r(e.adler, n, s, a) : e.state.wrap === 2 && (e.adler = i(e.adler, n, s, a)), e.next_in += s, e.total_in += s, s);
	}
	function y(e, t) {
		var n = e.max_chain_length, r = e.strstart, i, a, o = e.prev_length, s = e.nice_match, c = e.strstart > e.w_size - 262 ? e.strstart - (e.w_size - 262) : 0, l = e.window, u = e.w_mask, d = e.prev, f = e.strstart + 258, p = l[r + o - 1], m = l[r + o];
		e.prev_length >= e.good_match && (n >>= 2), s > e.lookahead && (s = e.lookahead);
		do
			if (i = t, l[i + o] === m && l[i + o - 1] === p && l[i] === l[r] && l[++i] === l[r + 1]) {
				r += 2, i++;
				do;
				while (l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && l[++r] === l[++i] && r < f);
				if (a = 258 - (f - r), r = f - 258, a > o) {
					if (e.match_start = t, o = a, a >= s) break;
					p = l[r + o - 1], m = l[r + o];
				}
			}
		while ((t = d[t & u]) > c && --n !== 0);
		return o <= e.lookahead ? o : e.lookahead;
	}
	function b(e) {
		var n = e.w_size, r, i, a, o, s;
		do {
			if (o = e.window_size - e.lookahead - e.strstart, e.strstart >= n + (n - 262)) {
				t.arraySet(e.window, e.window, n, n, 0), e.match_start -= n, e.strstart -= n, e.block_start -= n, r = i = e.hash_size;
				do
					a = e.head[--r], e.head[r] = a >= n ? a - n : 0;
				while (--i);
				r = i = n;
				do
					a = e.prev[--r], e.prev[r] = a >= n ? a - n : 0;
				while (--i);
				o += n;
			}
			if (e.strm.avail_in === 0) break;
			if (i = v(e.strm, e.window, e.strstart + e.lookahead, o), e.lookahead += i, e.lookahead + e.insert >= 3) for (s = e.strstart - e.insert, e.ins_h = e.window[s], e.ins_h = (e.ins_h << e.hash_shift ^ e.window[s + 1]) & e.hash_mask; e.insert && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[s + 3 - 1]) & e.hash_mask, e.prev[s & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = s, s++, e.insert--, !(e.lookahead + e.insert < 3)););
		} while (e.lookahead < 262 && e.strm.avail_in !== 0);
	}
	function x(e, t) {
		for (var r, i;;) {
			if (e.lookahead < 262) {
				if (b(e), e.lookahead < 262 && t === 0) return 1;
				if (e.lookahead === 0) break;
			}
			if (r = 0, e.lookahead >= 3 && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, r = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart), r !== 0 && e.strstart - r <= e.w_size - 262 && (e.match_length = y(e, r)), e.match_length >= 3) {
				if (i = n._tr_tally(e, e.strstart - e.match_start, e.match_length - 3), e.lookahead -= e.match_length, e.match_length <= e.max_lazy_match && e.lookahead >= 3) {
					e.match_length--;
					do
						e.strstart++, e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, r = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart;
					while (--e.match_length !== 0);
					e.strstart++;
				} else e.strstart += e.match_length, e.match_length = 0, e.ins_h = e.window[e.strstart], e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 1]) & e.hash_mask;
			} else i = n._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++;
			if (i && (h(e, !1), e.strm.avail_out === 0)) return 1;
		}
		return e.insert = e.strstart < 2 ? e.strstart : 2, t === 4 ? (h(e, !0), e.strm.avail_out === 0 ? 3 : 4) : e.last_lit && (h(e, !1), e.strm.avail_out === 0) ? 1 : 2;
	}
	function S(e, t) {
		for (var r, i, a;;) {
			if (e.lookahead < 262) {
				if (b(e), e.lookahead < 262 && t === 0) return 1;
				if (e.lookahead === 0) break;
			}
			if (r = 0, e.lookahead >= 3 && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, r = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart), e.prev_length = e.match_length, e.prev_match = e.match_start, e.match_length = 2, r !== 0 && e.prev_length < e.max_lazy_match && e.strstart - r <= e.w_size - 262 && (e.match_length = y(e, r), e.match_length <= 5 && (e.strategy === 1 || e.match_length === 3 && e.strstart - e.match_start > 4096) && (e.match_length = 2)), e.prev_length >= 3 && e.match_length <= e.prev_length) {
				a = e.strstart + e.lookahead - 3, i = n._tr_tally(e, e.strstart - 1 - e.prev_match, e.prev_length - 3), e.lookahead -= e.prev_length - 1, e.prev_length -= 2;
				do
					++e.strstart <= a && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, r = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart);
				while (--e.prev_length !== 0);
				if (e.match_available = 0, e.match_length = 2, e.strstart++, i && (h(e, !1), e.strm.avail_out === 0)) return 1;
			} else if (e.match_available) {
				if ((i = n._tr_tally(e, 0, e.window[e.strstart - 1])) && h(e, !1), e.strstart++, e.lookahead--, e.strm.avail_out === 0) return 1;
			} else e.match_available = 1, e.strstart++, e.lookahead--;
		}
		return e.match_available &&= (i = n._tr_tally(e, 0, e.window[e.strstart - 1]), 0), e.insert = e.strstart < 2 ? e.strstart : 2, t === 4 ? (h(e, !0), e.strm.avail_out === 0 ? 3 : 4) : e.last_lit && (h(e, !1), e.strm.avail_out === 0) ? 1 : 2;
	}
	function C(e, t, n, r, i) {
		this.good_length = e, this.max_lazy = t, this.nice_length = n, this.max_chain = r, this.func = i;
	}
	var w = [
		new C(0, 0, 0, 0, function(e, t) {
			var n = 65535;
			for (n > e.pending_buf_size - 5 && (n = e.pending_buf_size - 5);;) {
				if (e.lookahead <= 1) {
					if (b(e), e.lookahead === 0 && t === 0) return 1;
					if (e.lookahead === 0) break;
				}
				e.strstart += e.lookahead, e.lookahead = 0;
				var r = e.block_start + n;
				if ((e.strstart === 0 || e.strstart >= r) && (e.lookahead = e.strstart - r, e.strstart = r, h(e, !1), e.strm.avail_out === 0) || e.strstart - e.block_start >= e.w_size - 262 && (h(e, !1), e.strm.avail_out === 0)) return 1;
			}
			return e.insert = 0, t === 4 ? (h(e, !0), e.strm.avail_out === 0 ? 3 : 4) : (e.strstart > e.block_start && (h(e, !1), e.strm.avail_out), 1);
		}),
		new C(4, 4, 8, 4, x),
		new C(4, 5, 16, 8, x),
		new C(4, 6, 32, 32, x),
		new C(4, 4, 16, 16, S),
		new C(8, 16, 32, 32, S),
		new C(8, 16, 128, 128, S),
		new C(8, 32, 128, 256, S),
		new C(32, 128, 258, 1024, S),
		new C(32, 258, 258, 4096, S)
	];
	function T() {
		this.strm = null, this.status = 0, this.pending_buf = null, this.pending_buf_size = 0, this.pending_out = 0, this.pending = 0, this.wrap = 0, this.gzhead = null, this.gzindex = 0, this.method = 8, this.last_flush = -1, this.w_size = 0, this.w_bits = 0, this.w_mask = 0, this.window = null, this.window_size = 0, this.prev = null, this.head = null, this.ins_h = 0, this.hash_size = 0, this.hash_bits = 0, this.hash_mask = 0, this.hash_shift = 0, this.block_start = 0, this.match_length = 0, this.prev_match = 0, this.match_available = 0, this.strstart = 0, this.match_start = 0, this.lookahead = 0, this.prev_length = 0, this.max_chain_length = 0, this.max_lazy_match = 0, this.level = 0, this.strategy = 0, this.good_match = 0, this.nice_match = 0, this.dyn_ltree = new t.Buf16(1146), this.dyn_dtree = new t.Buf16(122), this.bl_tree = new t.Buf16(78), c(this.dyn_ltree), c(this.dyn_dtree), c(this.bl_tree), this.l_desc = null, this.d_desc = null, this.bl_desc = null, this.bl_count = new t.Buf16(16), this.heap = new t.Buf16(573), c(this.heap), this.heap_len = 0, this.heap_max = 0, this.depth = new t.Buf16(573), c(this.depth), this.l_buf = 0, this.lit_bufsize = 0, this.last_lit = 0, this.d_buf = 0, this.opt_len = 0, this.static_len = 0, this.matches = 0, this.insert = 0, this.bi_buf = 0, this.bi_valid = 0;
	}
	function E(e) {
		var t;
		return !e || !e.state ? o(e, -2) : (e.total_in = e.total_out = 0, e.data_type = 2, t = e.state, t.pending = 0, t.pending_out = 0, t.wrap < 0 && (t.wrap = -t.wrap), t.status = t.wrap ? 42 : 113, e.adler = t.wrap === 2 ? 0 : 1, t.last_flush = 0, n._tr_init(t), 0);
	}
	function D(e) {
		var t = E(e);
		return t === 0 && function(e) {
			e.window_size = 2 * e.w_size, c(e.head), e.max_lazy_match = w[e.level].max_lazy, e.good_match = w[e.level].good_length, e.nice_match = w[e.level].nice_length, e.max_chain_length = w[e.level].max_chain, e.strstart = 0, e.block_start = 0, e.lookahead = 0, e.insert = 0, e.match_length = e.prev_length = 2, e.match_available = 0, e.ins_h = 0;
		}(e.state), t;
	}
	function O(e, n, r, i, a, s) {
		if (!e) return -2;
		var c = 1;
		if (n === -1 && (n = 6), i < 0 ? (c = 0, i = -i) : i > 15 && (c = 2, i -= 16), a < 1 || a > 9 || r !== 8 || i < 8 || i > 15 || n < 0 || n > 9 || s < 0 || s > 4) return o(e, -2);
		i === 8 && (i = 9);
		var l = new T();
		return e.state = l, l.strm = e, l.wrap = c, l.gzhead = null, l.w_bits = i, l.w_size = 1 << l.w_bits, l.w_mask = l.w_size - 1, l.hash_bits = a + 7, l.hash_size = 1 << l.hash_bits, l.hash_mask = l.hash_size - 1, l.hash_shift = ~~((l.hash_bits + 3 - 1) / 3), l.window = new t.Buf8(l.w_size * 2), l.head = new t.Buf16(l.hash_size), l.prev = new t.Buf16(l.w_size), l.lit_bufsize = 1 << a + 6, l.pending_buf_size = l.lit_bufsize * 4, l.pending_buf = new t.Buf8(l.pending_buf_size), l.d_buf = +l.lit_bufsize, l.l_buf = 3 * l.lit_bufsize, l.level = n, l.strategy = s, l.method = r, D(e);
	}
	e.deflateInit = function(e, t) {
		return O(e, t, 8, 15, 8, 0);
	}, e.deflateInit2 = O, e.deflateReset = D, e.deflateResetKeep = E, e.deflateSetHeader = function(e, t) {
		return !e || !e.state || e.state.wrap !== 2 ? -2 : (e.state.gzhead = t, 0);
	}, e.deflate = function(e, t) {
		var r, a, u, d;
		if (!e || !e.state || t > 5 || t < 0) return e ? o(e, -2) : -2;
		if (a = e.state, !e.output || !e.input && e.avail_in !== 0 || a.status === 666 && t !== 4) return o(e, e.avail_out === 0 ? -5 : -2);
		if (a.strm = e, r = a.last_flush, a.last_flush = t, a.status === 42) {
			if (a.wrap === 2) e.adler = 0, g(a, 31), g(a, 139), g(a, 8), a.gzhead ? (g(a, +!!a.gzhead.text + (a.gzhead.hcrc ? 2 : 0) + (a.gzhead.extra ? 4 : 0) + (a.gzhead.name ? 8 : 0) + (a.gzhead.comment ? 16 : 0)), g(a, a.gzhead.time & 255), g(a, a.gzhead.time >> 8 & 255), g(a, a.gzhead.time >> 16 & 255), g(a, a.gzhead.time >> 24 & 255), g(a, a.level === 9 ? 2 : a.strategy >= 2 || a.level < 2 ? 4 : 0), g(a, a.gzhead.os & 255), a.gzhead.extra && a.gzhead.extra.length && (g(a, a.gzhead.extra.length & 255), g(a, a.gzhead.extra.length >> 8 & 255)), a.gzhead.hcrc && (e.adler = i(e.adler, a.pending_buf, a.pending, 0)), a.gzindex = 0, a.status = 69) : (g(a, 0), g(a, 0), g(a, 0), g(a, 0), g(a, 0), g(a, a.level === 9 ? 2 : a.strategy >= 2 || a.level < 2 ? 4 : 0), g(a, 3), a.status = 113);
			else {
				var f = 8 + (a.w_bits - 8 << 4) << 8, p = -1;
				p = a.strategy >= 2 || a.level < 2 ? 0 : a.level < 6 ? 1 : a.level === 6 ? 2 : 3, f |= p << 6, a.strstart !== 0 && (f |= 32), f += 31 - f % 31, a.status = 113, _(a, f), a.strstart !== 0 && (_(a, e.adler >>> 16), _(a, e.adler & 65535)), e.adler = 1;
			}
		}
		if (a.status === 69) {
			if (a.gzhead.extra) {
				for (u = a.pending; a.gzindex < (a.gzhead.extra.length & 65535) && !(a.pending === a.pending_buf_size && (a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), l(e), u = a.pending, a.pending === a.pending_buf_size));) g(a, a.gzhead.extra[a.gzindex] & 255), a.gzindex++;
				a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), a.gzindex === a.gzhead.extra.length && (a.gzindex = 0, a.status = 73);
			} else a.status = 73;
		}
		if (a.status === 73) {
			if (a.gzhead.name) {
				u = a.pending;
				do {
					if (a.pending === a.pending_buf_size && (a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), l(e), u = a.pending, a.pending === a.pending_buf_size)) {
						d = 1;
						break;
					}
					d = a.gzindex < a.gzhead.name.length ? a.gzhead.name.charCodeAt(a.gzindex++) & 255 : 0, g(a, d);
				} while (d !== 0);
				a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), d === 0 && (a.gzindex = 0, a.status = 91);
			} else a.status = 91;
		}
		if (a.status === 91) {
			if (a.gzhead.comment) {
				u = a.pending;
				do {
					if (a.pending === a.pending_buf_size && (a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), l(e), u = a.pending, a.pending === a.pending_buf_size)) {
						d = 1;
						break;
					}
					d = a.gzindex < a.gzhead.comment.length ? a.gzhead.comment.charCodeAt(a.gzindex++) & 255 : 0, g(a, d);
				} while (d !== 0);
				a.gzhead.hcrc && a.pending > u && (e.adler = i(e.adler, a.pending_buf, a.pending - u, u)), d === 0 && (a.status = 103);
			} else a.status = 103;
		}
		if (a.status === 103 && (a.gzhead.hcrc ? (a.pending + 2 > a.pending_buf_size && l(e), a.pending + 2 <= a.pending_buf_size && (g(a, e.adler & 255), g(a, e.adler >> 8 & 255), e.adler = 0, a.status = 113)) : a.status = 113), a.pending !== 0) {
			if (l(e), e.avail_out === 0) return a.last_flush = -1, 0;
		} else if (e.avail_in === 0 && s(t) <= s(r) && t !== 4) return o(e, -5);
		if (a.status === 666 && e.avail_in !== 0) return o(e, -5);
		if (e.avail_in !== 0 || a.lookahead !== 0 || t !== 0 && a.status !== 666) {
			var m = a.strategy === 2 ? function(e, t) {
				for (var r;;) {
					if (e.lookahead === 0 && (b(e), e.lookahead === 0)) {
						if (t === 0) return 1;
						break;
					}
					if (e.match_length = 0, r = n._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++, r && (h(e, !1), e.strm.avail_out === 0)) return 1;
				}
				return e.insert = 0, t === 4 ? (h(e, !0), e.strm.avail_out === 0 ? 3 : 4) : e.last_lit && (h(e, !1), e.strm.avail_out === 0) ? 1 : 2;
			}(a, t) : a.strategy === 3 ? function(e, t) {
				for (var r, i, a, o, s = e.window;;) {
					if (e.lookahead <= 258) {
						if (b(e), e.lookahead <= 258 && t === 0) return 1;
						if (e.lookahead === 0) break;
					}
					if (e.match_length = 0, e.lookahead >= 3 && e.strstart > 0 && (a = e.strstart - 1, (i = s[a]) === s[++a] && i === s[++a] && i === s[++a])) {
						o = e.strstart + 258;
						do;
						while (i === s[++a] && i === s[++a] && i === s[++a] && i === s[++a] && i === s[++a] && i === s[++a] && i === s[++a] && i === s[++a] && a < o);
						e.match_length = 258 - (o - a), e.match_length > e.lookahead && (e.match_length = e.lookahead);
					}
					if (e.match_length >= 3 ? (r = n._tr_tally(e, 1, e.match_length - 3), e.lookahead -= e.match_length, e.strstart += e.match_length, e.match_length = 0) : (r = n._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++), r && (h(e, !1), e.strm.avail_out === 0)) return 1;
				}
				return e.insert = 0, t === 4 ? (h(e, !0), e.strm.avail_out === 0 ? 3 : 4) : e.last_lit && (h(e, !1), e.strm.avail_out === 0) ? 1 : 2;
			}(a, t) : w[a.level].func(a, t);
			if ((m === 3 || m === 4) && (a.status = 666), m === 1 || m === 3) return e.avail_out === 0 && (a.last_flush = -1), 0;
			if (m === 2 && (t === 1 ? n._tr_align(a) : t !== 5 && (n._tr_stored_block(a, 0, 0, !1), t === 3 && (c(a.head), a.lookahead === 0 && (a.strstart = 0, a.block_start = 0, a.insert = 0))), l(e), e.avail_out === 0)) return a.last_flush = -1, 0;
		}
		return t === 4 ? a.wrap <= 0 ? 1 : (a.wrap === 2 ? (g(a, e.adler & 255), g(a, e.adler >> 8 & 255), g(a, e.adler >> 16 & 255), g(a, e.adler >> 24 & 255), g(a, e.total_in & 255), g(a, e.total_in >> 8 & 255), g(a, e.total_in >> 16 & 255), g(a, e.total_in >> 24 & 255)) : (_(a, e.adler >>> 16), _(a, e.adler & 65535)), l(e), a.wrap > 0 && (a.wrap = -a.wrap), +(a.pending === 0)) : 0;
	}, e.deflateEnd = function(e) {
		var t;
		return !e || !e.state ? -2 : (t = e.state.status) !== 42 && t !== 69 && t !== 73 && t !== 91 && t !== 103 && t !== 113 && t !== 666 ? o(e, -2) : (e.state = null, t === 113 ? o(e, -3) : 0);
	}, e.deflateSetDictionary = function(e, n) {
		var i = n.length, a, o, s, l, u, d, f, p;
		if (!e || !e.state || (a = e.state, (l = a.wrap) === 2 || l === 1 && a.status !== 42 || a.lookahead)) return -2;
		for (l === 1 && (e.adler = r(e.adler, n, i, 0)), a.wrap = 0, i >= a.w_size && (l === 0 && (c(a.head), a.strstart = 0, a.block_start = 0, a.insert = 0), p = new t.Buf8(a.w_size), t.arraySet(p, n, i - a.w_size, a.w_size, 0), n = p, i = a.w_size), u = e.avail_in, d = e.next_in, f = e.input, e.avail_in = i, e.next_in = 0, e.input = n, b(a); a.lookahead >= 3;) {
			o = a.strstart, s = a.lookahead - 2;
			do
				a.ins_h = (a.ins_h << a.hash_shift ^ a.window[o + 3 - 1]) & a.hash_mask, a.prev[o & a.w_mask] = a.head[a.ins_h], a.head[a.ins_h] = o, o++;
			while (--s);
			a.strstart = o, a.lookahead = 2, b(a);
		}
		return a.strstart += a.lookahead, a.block_start = a.strstart, a.insert = a.lookahead, a.lookahead = 0, a.match_length = a.prev_length = 2, a.match_available = 0, e.next_in = d, e.input = f, e.avail_in = u, a.wrap = l, 0;
	}, e.deflateInfo = "pako deflate (from Nodeca project)";
})), 
// node_modules/pako/lib/utils/strings.js
g = /* @__PURE__ */ e(((e) => {
	var t = u(), n = !0, r = !0;
	try {
		String.fromCharCode.apply(null, [0]);
	} catch {
		n = !1;
	}
	try {
		String.fromCharCode.apply(null, /* @__PURE__ */ new Uint8Array(1));
	} catch {
		r = !1;
	}
	for (var i = new t.Buf8(256), a = 0; a < 256; a++) i[a] = a >= 252 ? 6 : a >= 248 ? 5 : a >= 240 ? 4 : a >= 224 ? 3 : a >= 192 ? 2 : 1;
	function o(e, i) {
		if (i < 65534 && (e.subarray && r || !e.subarray && n)) return String.fromCharCode.apply(null, t.shrinkBuf(e, i));
		for (var a = "", o = 0; o < i; o++) a += String.fromCharCode(e[o]);
		return a;
	}
	i[254] = i[254] = 1, e.string2buf = function(e) {
		var n, r, i, a, o, s = e.length, c = 0;
		for (a = 0; a < s; a++) ((r = e.charCodeAt(a)) & 64512) == 55296 && a + 1 < s && ((i = e.charCodeAt(a + 1)) & 64512) == 56320 && (r = 65536 + (r - 55296 << 10) + (i - 56320), a++), c += r < 128 ? 1 : r < 2048 ? 2 : r < 65536 ? 3 : 4;
		for (n = new t.Buf8(c), a = o = 0; o < c; a++) ((r = e.charCodeAt(a)) & 64512) == 55296 && a + 1 < s && ((i = e.charCodeAt(a + 1)) & 64512) == 56320 && (r = 65536 + (r - 55296 << 10) + (i - 56320), a++), r < 128 ? n[o++] = r : (r < 2048 ? n[o++] = 192 | r >>> 6 : (r < 65536 ? n[o++] = 224 | r >>> 12 : (n[o++] = 240 | r >>> 18, n[o++] = 128 | r >>> 12 & 63), n[o++] = 128 | r >>> 6 & 63), n[o++] = 128 | r & 63);
		return n;
	}, e.buf2binstring = function(e) {
		return o(e, e.length);
	}, e.binstring2buf = function(e) {
		for (var n = new t.Buf8(e.length), r = 0, i = n.length; r < i; r++) n[r] = e.charCodeAt(r);
		return n;
	}, e.buf2string = function(e, t) {
		var n, r, a, s, c = t || e.length, l = Array(c * 2);
		for (n = r = 0; n < c;) if ((a = e[n++]) < 128) l[r++] = a;
		else if ((s = i[a]) > 4) l[r++] = 65533, n += s - 1;
		else {
			for (a &= s === 2 ? 31 : s === 3 ? 15 : 7; s > 1 && n < c;) a = a << 6 | e[n++] & 63, s--;
			s > 1 ? l[r++] = 65533 : a < 65536 ? l[r++] = a : (a -= 65536, l[r++] = 55296 | a >> 10 & 1023, l[r++] = 56320 | a & 1023);
		}
		return o(l, r);
	}, e.utf8border = function(e, t) {
		var n;
		for ((t ||= e.length) > e.length && (t = e.length), n = t - 1; n >= 0 && (e[n] & 192) == 128;) n--;
		return n < 0 || n === 0 ? t : n + i[e[n]] > t ? n : t;
	};
})), 
// node_modules/pako/lib/zlib/zstream.js
_ = /* @__PURE__ */ e(((e, t) => {
	t.exports = function() {
		this.input = null, this.next_in = 0, this.avail_in = 0, this.total_in = 0, this.output = null, this.next_out = 0, this.avail_out = 0, this.total_out = 0, this.msg = "", this.state = null, this.data_type = 2, this.adler = 0;
	};
})), 
// node_modules/pako/lib/deflate.js
v = /* @__PURE__ */ e(((e) => {
	var t = h(), n = u(), r = g(), i = m(), a = _(), o = Object.prototype.toString, s = 0, c = 4, l = 0, d = 1, f = 2;
	function p(e) {
		if (!(this instanceof p)) return new p(e);
		this.options = n.assign({
			level: -1,
			method: 8,
			chunkSize: 16384,
			windowBits: 15,
			memLevel: 8,
			strategy: 0,
			to: ""
		}, e || {});
		var s = this.options;
		s.raw && s.windowBits > 0 ? s.windowBits = -s.windowBits : s.gzip && s.windowBits > 0 && s.windowBits < 16 && (s.windowBits += 16), this.err = 0, this.msg = "", this.ended = !1, this.chunks = [], this.strm = new a(), this.strm.avail_out = 0;
		var c = t.deflateInit2(this.strm, s.level, s.method, s.windowBits, s.memLevel, s.strategy);
		if (c !== l) throw Error(i[c]);
		if (s.header && t.deflateSetHeader(this.strm, s.header), s.dictionary) {
			var u = typeof s.dictionary == "string" ? r.string2buf(s.dictionary) : o.call(s.dictionary) === "[object ArrayBuffer]" ? new Uint8Array(s.dictionary) : s.dictionary;
			if ((c = t.deflateSetDictionary(this.strm, u)) !== l) throw Error(i[c]);
			this._dict_set = !0;
		}
	}
	function v(e, t) {
		var n = new p(t);
		if (n.push(e, !0), n.err) throw n.msg || i[n.err];
		return n.result;
	}
	p.prototype.push = function(e, i) {
		var a = this.strm, u = this.options.chunkSize, p, m;
		if (this.ended) return !1;
		m = i === ~~i ? i : i === !0 ? c : s, a.input = typeof e == "string" ? r.string2buf(e) : o.call(e) === "[object ArrayBuffer]" ? new Uint8Array(e) : e, a.next_in = 0, a.avail_in = a.input.length;
		do {
			if (a.avail_out === 0 && (a.output = new n.Buf8(u), a.next_out = 0, a.avail_out = u), (p = t.deflate(a, m)) !== d && p !== l) return this.onEnd(p), this.ended = !0, !1;
			(a.avail_out === 0 || a.avail_in === 0 && (m === c || m === f)) && (this.options.to === "string" ? this.onData(r.buf2binstring(n.shrinkBuf(a.output, a.next_out))) : this.onData(n.shrinkBuf(a.output, a.next_out)));
		} while ((a.avail_in > 0 || a.avail_out === 0) && p !== d);
		return m === c ? (p = t.deflateEnd(this.strm), this.onEnd(p), this.ended = !0, p === l) : (m === f && (this.onEnd(l), a.avail_out = 0), !0);
	}, p.prototype.onData = function(e) {
		this.chunks.push(e);
	}, p.prototype.onEnd = function(e) {
		e === l && (this.result = this.options.to === "string" ? this.chunks.join("") : n.flattenChunks(this.chunks)), this.chunks = [], this.err = e, this.msg = this.strm.msg;
	}, e.Deflate = p, e.deflate = v, e.deflateRaw = function(e, t) {
		return t ||= {}, t.raw = !0, v(e, t);
	}, e.gzip = function(e, t) {
		return t ||= {}, t.gzip = !0, v(e, t);
	};
})), 
// node_modules/pako/lib/zlib/inffast.js
y = /* @__PURE__ */ e(((e, t) => {
	t.exports = function(e, t) {
		var n = e.state, r = e.next_in, i, a, o, s, c, l, u, d, f, p, m, h, g, _, v, y, b, x, S, C, w, T = e.input, E;
		i = r + (e.avail_in - 5), a = e.next_out, E = e.output, o = a - (t - e.avail_out), s = a + (e.avail_out - 257), c = n.dmax, l = n.wsize, u = n.whave, d = n.wnext, f = n.window, p = n.hold, m = n.bits, h = n.lencode, g = n.distcode, _ = (1 << n.lenbits) - 1, v = (1 << n.distbits) - 1;
		e: do
			for (m < 15 && (p += T[r++] << m, m += 8, p += T[r++] << m, m += 8), y = h[p & _];;) {
				if (b = y >>> 24, p >>>= b, m -= b, (b = y >>> 16 & 255) == 0) E[a++] = y & 65535;
				else if (b & 16) for (x = y & 65535, (b &= 15) && (m < b && (p += T[r++] << m, m += 8), x += p & (1 << b) - 1, p >>>= b, m -= b), m < 15 && (p += T[r++] << m, m += 8, p += T[r++] << m, m += 8), y = g[p & v];;) {
					if (b = y >>> 24, p >>>= b, m -= b, (b = y >>> 16 & 255) & 16) {
						if (S = y & 65535, b &= 15, m < b && (p += T[r++] << m, (m += 8) < b && (p += T[r++] << m, m += 8)), (S += p & (1 << b) - 1) > c) {
							e.msg = "invalid distance too far back", n.mode = 30;
							break e;
						}
						if (p >>>= b, m -= b, b = a - o, S > b) {
							if ((b = S - b) > u && n.sane) {
								e.msg = "invalid distance too far back", n.mode = 30;
								break e;
							}
							if (C = 0, w = f, d === 0) {
								if (C += l - b, b < x) {
									x -= b;
									do
										E[a++] = f[C++];
									while (--b);
									C = a - S, w = E;
								}
							} else if (d < b) {
								if (C += l + d - b, (b -= d) < x) {
									x -= b;
									do
										E[a++] = f[C++];
									while (--b);
									if (C = 0, d < x) {
										b = d, x -= b;
										do
											E[a++] = f[C++];
										while (--b);
										C = a - S, w = E;
									}
								}
							} else if (C += d - b, b < x) {
								x -= b;
								do
									E[a++] = f[C++];
								while (--b);
								C = a - S, w = E;
							}
							for (; x > 2;) E[a++] = w[C++], E[a++] = w[C++], E[a++] = w[C++], x -= 3;
							x && (E[a++] = w[C++], x > 1 && (E[a++] = w[C++]));
						} else {
							C = a - S;
							do
								E[a++] = E[C++], E[a++] = E[C++], E[a++] = E[C++], x -= 3;
							while (x > 2);
							x && (E[a++] = E[C++], x > 1 && (E[a++] = E[C++]));
						}
					} else if (b & 64) {
						e.msg = "invalid distance code", n.mode = 30;
						break e;
					} else {
						y = g[(y & 65535) + (p & (1 << b) - 1)];
						continue;
					}
					break;
				}
				else if (!(b & 64)) {
					y = h[(y & 65535) + (p & (1 << b) - 1)];
					continue;
				} else if (b & 32) {
					n.mode = 12;
					break e;
				} else {
					e.msg = "invalid literal/length code", n.mode = 30;
					break e;
				}
				break;
			}
		while (r < i && a < s);
		x = m >> 3, r -= x, m -= x << 3, p &= (1 << m) - 1, e.next_in = r, e.next_out = a, e.avail_in = r < i ? 5 + (i - r) : 5 - (r - i), e.avail_out = a < s ? 257 + (s - a) : 257 - (a - s), n.hold = p, n.bits = m;
	};
})), 
// node_modules/pako/lib/zlib/inftrees.js
b = /* @__PURE__ */ e(((e, t) => {
	var n = u(), r = 15, i = 852, a = 592, o = 0, s = 1, c = 2, l = [
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10,
		11,
		13,
		15,
		17,
		19,
		23,
		27,
		31,
		35,
		43,
		51,
		59,
		67,
		83,
		99,
		115,
		131,
		163,
		195,
		227,
		258,
		0,
		0
	], d = [
		16,
		16,
		16,
		16,
		16,
		16,
		16,
		16,
		17,
		17,
		17,
		17,
		18,
		18,
		18,
		18,
		19,
		19,
		19,
		19,
		20,
		20,
		20,
		20,
		21,
		21,
		21,
		21,
		16,
		72,
		78
	], f = [
		1,
		2,
		3,
		4,
		5,
		7,
		9,
		13,
		17,
		25,
		33,
		49,
		65,
		97,
		129,
		193,
		257,
		385,
		513,
		769,
		1025,
		1537,
		2049,
		3073,
		4097,
		6145,
		8193,
		12289,
		16385,
		24577,
		0,
		0
	], p = [
		16,
		16,
		16,
		16,
		17,
		17,
		18,
		18,
		19,
		19,
		20,
		20,
		21,
		21,
		22,
		22,
		23,
		23,
		24,
		24,
		25,
		25,
		26,
		26,
		27,
		27,
		28,
		28,
		29,
		29,
		64,
		64
	];
	t.exports = function(e, t, u, m, h, g, _, v) {
		var y = v.bits, b = 0, x = 0, S = 0, C = 0, w = 0, T = 0, E = 0, D = 0, O = 0, k = 0, A, j, M, N, P, F = null, I = 0, L, R = new n.Buf16(r + 1), z = new n.Buf16(r + 1), B = null, V = 0, H, U, W;
		for (b = 0; b <= r; b++) R[b] = 0;
		for (x = 0; x < m; x++) R[t[u + x]]++;
		for (w = y, C = r; C >= 1 && R[C] === 0; C--);
		if (w > C && (w = C), C === 0) return h[g++] = 20971520, h[g++] = 20971520, v.bits = 1, 0;
		for (S = 1; S < C && R[S] === 0; S++);
		for (w < S && (w = S), b = D = 1; b <= r; b++) if (D <<= 1, (D -= R[b]) < 0) return -1;
		if (D > 0 && (e === o || C !== 1)) return -1;
		for (z[1] = 0, b = 1; b < r; b++) z[b + 1] = z[b] + R[b];
		for (x = 0; x < m; x++) t[u + x] !== 0 && (_[z[t[u + x]]++] = x);
		if (e === o ? (F = B = _, L = 19) : e === s ? (F = l, I -= 257, B = d, V -= 257, L = 256) : (F = f, B = p, L = -1), x = k = 0, b = S, P = g, T = w, E = 0, M = -1, O = 1 << w, N = O - 1, e === s && O > i || e === c && O > a) return 1;
		for (;;) {
			H = b - E, _[x] < L ? (U = 0, W = _[x]) : _[x] > L ? (U = B[V + _[x]], W = F[I + _[x]]) : (U = 96, W = 0), A = 1 << b - E, S = j = 1 << T;
			do
				j -= A, h[P + (k >> E) + j] = H << 24 | U << 16 | W;
			while (j !== 0);
			for (A = 1 << b - 1; k & A;) A >>= 1;
			if (A === 0 ? k = 0 : (k &= A - 1, k += A), x++, --R[b] === 0) {
				if (b === C) break;
				b = t[u + _[x]];
			}
			if (b > w && (k & N) !== M) {
				for (E === 0 && (E = w), P += S, T = b - E, D = 1 << T; T + E < C && !((D -= R[T + E]) <= 0);) T++, D <<= 1;
				if (O += 1 << T, e === s && O > i || e === c && O > a) return 1;
				h[M = k & N] = w << 24 | T << 16 | P - g;
			}
		}
		return k !== 0 && (h[P + k] = b - E << 24 | 4194304), v.bits = w, 0;
	};
})), 
// node_modules/pako/lib/zlib/inflate.js
x = /* @__PURE__ */ e(((e) => {
	var t = u(), n = f(), r = p(), i = y(), a = b();
	function o(e) {
		return (e >>> 24 & 255) + (e >>> 8 & 65280) + ((e & 65280) << 8) + ((e & 255) << 24);
	}
	function s() {
		this.mode = 0, this.last = !1, this.wrap = 0, this.havedict = !1, this.flags = 0, this.dmax = 0, this.check = 0, this.total = 0, this.head = null, this.wbits = 0, this.wsize = 0, this.whave = 0, this.wnext = 0, this.window = null, this.hold = 0, this.bits = 0, this.length = 0, this.offset = 0, this.extra = 0, this.lencode = null, this.distcode = null, this.lenbits = 0, this.distbits = 0, this.ncode = 0, this.nlen = 0, this.ndist = 0, this.have = 0, this.next = null, this.lens = new t.Buf16(320), this.work = new t.Buf16(288), this.lendyn = null, this.distdyn = null, this.sane = 0, this.back = 0, this.was = 0;
	}
	function c(e) {
		var n;
		return !e || !e.state ? -2 : (n = e.state, e.total_in = e.total_out = n.total = 0, e.msg = "", n.wrap && (e.adler = n.wrap & 1), n.mode = 1, n.last = 0, n.havedict = 0, n.dmax = 32768, n.head = null, n.hold = 0, n.bits = 0, n.lencode = n.lendyn = new t.Buf32(852), n.distcode = n.distdyn = new t.Buf32(592), n.sane = 1, n.back = -1, 0);
	}
	function l(e) {
		var t;
		return !e || !e.state ? -2 : (t = e.state, t.wsize = 0, t.whave = 0, t.wnext = 0, c(e));
	}
	function d(e, t) {
		var n, r;
		return !e || !e.state || (r = e.state, t < 0 ? (n = 0, t = -t) : (n = (t >> 4) + 1, t < 48 && (t &= 15)), t && (t < 8 || t > 15)) ? -2 : (r.window !== null && r.wbits !== t && (r.window = null), r.wrap = n, r.wbits = t, l(e));
	}
	function m(e, t) {
		var n, r;
		return e ? (r = new s(), e.state = r, r.window = null, (n = d(e, t)) !== 0 && (e.state = null), n) : -2;
	}
	var h = !0, g, _;
	function v(e) {
		if (h) {
			var n;
			for (g = new t.Buf32(512), _ = new t.Buf32(32), n = 0; n < 144;) e.lens[n++] = 8;
			for (; n < 256;) e.lens[n++] = 9;
			for (; n < 280;) e.lens[n++] = 7;
			for (; n < 288;) e.lens[n++] = 8;
			for (a(1, e.lens, 0, 288, g, 0, e.work, { bits: 9 }), n = 0; n < 32;) e.lens[n++] = 5;
			a(2, e.lens, 0, 32, _, 0, e.work, { bits: 5 }), h = !1;
		}
		e.lencode = g, e.lenbits = 9, e.distcode = _, e.distbits = 5;
	}
	function x(e, n, r, i) {
		var a, o = e.state;
		return o.window === null && (o.wsize = 1 << o.wbits, o.wnext = 0, o.whave = 0, o.window = new t.Buf8(o.wsize)), i >= o.wsize ? (t.arraySet(o.window, n, r - o.wsize, o.wsize, 0), o.wnext = 0, o.whave = o.wsize) : ((a = o.wsize - o.wnext) > i && (a = i), t.arraySet(o.window, n, r - i, a, o.wnext), (i -= a) ? (t.arraySet(o.window, n, r - i, i, 0), o.wnext = i, o.whave = o.wsize) : (o.wnext += a, o.wnext === o.wsize && (o.wnext = 0), o.whave < o.wsize && (o.whave += a))), 0;
	}
	e.inflateReset = l, e.inflateReset2 = d, e.inflateResetKeep = c, e.inflateInit = function(e) {
		return m(e, 15);
	}, e.inflateInit2 = m, e.inflate = function(e, s) {
		var c, l, u, d, f, p, m, h, g, _, y, b, S, C, w = 0, T, E, D, O, k, A, j, M, N = new t.Buf8(4), P, F, I = [
			16,
			17,
			18,
			0,
			8,
			7,
			9,
			6,
			10,
			5,
			11,
			4,
			12,
			3,
			13,
			2,
			14,
			1,
			15
		];
		if (!e || !e.state || !e.output || !e.input && e.avail_in !== 0) return -2;
		(c = e.state).mode === 12 && (c.mode = 13), f = e.next_out, u = e.output, m = e.avail_out, d = e.next_in, l = e.input, p = e.avail_in, h = c.hold, g = c.bits, _ = p, y = m, M = 0;
		e: for (;;) switch (c.mode) {
			case 1:
				if (c.wrap === 0) {
					c.mode = 13;
					break;
				}
				for (; g < 16;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if (c.wrap & 2 && h === 35615) {
					c.check = 0, N[0] = h & 255, N[1] = h >>> 8 & 255, c.check = r(c.check, N, 2, 0), g = h = 0, c.mode = 2;
					break;
				}
				if (c.flags = 0, c.head && (c.head.done = !1), !(c.wrap & 1) || (((h & 255) << 8) + (h >> 8)) % 31) {
					e.msg = "incorrect header check", c.mode = 30;
					break;
				}
				if ((h & 15) != 8) {
					e.msg = "unknown compression method", c.mode = 30;
					break;
				}
				if (h >>>= 4, g -= 4, j = (h & 15) + 8, c.wbits === 0) c.wbits = j;
				else if (j > c.wbits) {
					e.msg = "invalid window size", c.mode = 30;
					break;
				}
				c.dmax = 1 << j, e.adler = c.check = 1, c.mode = h & 512 ? 10 : 12, g = h = 0;
				break;
			case 2:
				for (; g < 16;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if (c.flags = h, (c.flags & 255) != 8) {
					e.msg = "unknown compression method", c.mode = 30;
					break;
				}
				if (c.flags & 57344) {
					e.msg = "unknown header flags set", c.mode = 30;
					break;
				}
				c.head && (c.head.text = h >> 8 & 1), c.flags & 512 && (N[0] = h & 255, N[1] = h >>> 8 & 255, c.check = r(c.check, N, 2, 0)), g = h = 0, c.mode = 3;
			case 3:
				for (; g < 32;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				c.head && (c.head.time = h), c.flags & 512 && (N[0] = h & 255, N[1] = h >>> 8 & 255, N[2] = h >>> 16 & 255, N[3] = h >>> 24 & 255, c.check = r(c.check, N, 4, 0)), g = h = 0, c.mode = 4;
			case 4:
				for (; g < 16;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				c.head && (c.head.xflags = h & 255, c.head.os = h >> 8), c.flags & 512 && (N[0] = h & 255, N[1] = h >>> 8 & 255, c.check = r(c.check, N, 2, 0)), g = h = 0, c.mode = 5;
			case 5:
				if (c.flags & 1024) {
					for (; g < 16;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					c.length = h, c.head && (c.head.extra_len = h), c.flags & 512 && (N[0] = h & 255, N[1] = h >>> 8 & 255, c.check = r(c.check, N, 2, 0)), g = h = 0;
				} else c.head && (c.head.extra = null);
				c.mode = 6;
			case 6:
				if (c.flags & 1024 && ((b = c.length) > p && (b = p), b && (c.head && (j = c.head.extra_len - c.length, c.head.extra || (c.head.extra = Array(c.head.extra_len)), t.arraySet(c.head.extra, l, d, b, j)), c.flags & 512 && (c.check = r(c.check, l, b, d)), p -= b, d += b, c.length -= b), c.length)) break e;
				c.length = 0, c.mode = 7;
			case 7:
				if (c.flags & 2048) {
					if (p === 0) break e;
					b = 0;
					do
						j = l[d + b++], c.head && j && c.length < 65536 && (c.head.name += String.fromCharCode(j));
					while (j && b < p);
					if (c.flags & 512 && (c.check = r(c.check, l, b, d)), p -= b, d += b, j) break e;
				} else c.head && (c.head.name = null);
				c.length = 0, c.mode = 8;
			case 8:
				if (c.flags & 4096) {
					if (p === 0) break e;
					b = 0;
					do
						j = l[d + b++], c.head && j && c.length < 65536 && (c.head.comment += String.fromCharCode(j));
					while (j && b < p);
					if (c.flags & 512 && (c.check = r(c.check, l, b, d)), p -= b, d += b, j) break e;
				} else c.head && (c.head.comment = null);
				c.mode = 9;
			case 9:
				if (c.flags & 512) {
					for (; g < 16;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					if (h !== (c.check & 65535)) {
						e.msg = "header crc mismatch", c.mode = 30;
						break;
					}
					g = h = 0;
				}
				c.head && (c.head.hcrc = c.flags >> 9 & 1, c.head.done = !0), e.adler = c.check = 0, c.mode = 12;
				break;
			case 10:
				for (; g < 32;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				e.adler = c.check = o(h), g = h = 0, c.mode = 11;
			case 11:
				if (c.havedict === 0) return e.next_out = f, e.avail_out = m, e.next_in = d, e.avail_in = p, c.hold = h, c.bits = g, 2;
				e.adler = c.check = 1, c.mode = 12;
			case 12: if (s === 5 || s === 6) break e;
			case 13:
				if (c.last) {
					h >>>= g & 7, g -= g & 7, c.mode = 27;
					break;
				}
				for (; g < 3;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				switch (c.last = h & 1, h >>>= 1, --g, h & 3) {
					case 0:
						c.mode = 14;
						break;
					case 1:
						if (v(c), c.mode = 20, s === 6) {
							h >>>= 2, g -= 2;
							break e;
						}
						break;
					case 2:
						c.mode = 17;
						break;
					case 3: e.msg = "invalid block type", c.mode = 30;
				}
				h >>>= 2, g -= 2;
				break;
			case 14:
				for (h >>>= g & 7, g -= g & 7; g < 32;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if ((h & 65535) != (h >>> 16 ^ 65535)) {
					e.msg = "invalid stored block lengths", c.mode = 30;
					break;
				}
				if (c.length = h & 65535, g = h = 0, c.mode = 15, s === 6) break e;
			case 15: c.mode = 16;
			case 16:
				if (b = c.length) {
					if (b > p && (b = p), b > m && (b = m), b === 0) break e;
					t.arraySet(u, l, d, b, f), p -= b, d += b, m -= b, f += b, c.length -= b;
					break;
				}
				c.mode = 12;
				break;
			case 17:
				for (; g < 14;) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if (c.nlen = (h & 31) + 257, h >>>= 5, g -= 5, c.ndist = (h & 31) + 1, h >>>= 5, g -= 5, c.ncode = (h & 15) + 4, h >>>= 4, g -= 4, c.nlen > 286 || c.ndist > 30) {
					e.msg = "too many length or distance symbols", c.mode = 30;
					break;
				}
				c.have = 0, c.mode = 18;
			case 18:
				for (; c.have < c.ncode;) {
					for (; g < 3;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					c.lens[I[c.have++]] = h & 7, h >>>= 3, g -= 3;
				}
				for (; c.have < 19;) c.lens[I[c.have++]] = 0;
				if (c.lencode = c.lendyn, c.lenbits = 7, P = { bits: c.lenbits }, M = a(0, c.lens, 0, 19, c.lencode, 0, c.work, P), c.lenbits = P.bits, M) {
					e.msg = "invalid code lengths set", c.mode = 30;
					break;
				}
				c.have = 0, c.mode = 19;
			case 19:
				for (; c.have < c.nlen + c.ndist;) {
					for (; w = c.lencode[h & (1 << c.lenbits) - 1], T = w >>> 24, E = w >>> 16 & 255, D = w & 65535, !(T <= g);) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					if (D < 16) h >>>= T, g -= T, c.lens[c.have++] = D;
					else {
						if (D === 16) {
							for (F = T + 2; g < F;) {
								if (p === 0) break e;
								p--, h += l[d++] << g, g += 8;
							}
							if (h >>>= T, g -= T, c.have === 0) {
								e.msg = "invalid bit length repeat", c.mode = 30;
								break;
							}
							j = c.lens[c.have - 1], b = 3 + (h & 3), h >>>= 2, g -= 2;
						} else if (D === 17) {
							for (F = T + 3; g < F;) {
								if (p === 0) break e;
								p--, h += l[d++] << g, g += 8;
							}
							h >>>= T, g -= T, j = 0, b = 3 + (h & 7), h >>>= 3, g -= 3;
						} else {
							for (F = T + 7; g < F;) {
								if (p === 0) break e;
								p--, h += l[d++] << g, g += 8;
							}
							h >>>= T, g -= T, j = 0, b = 11 + (h & 127), h >>>= 7, g -= 7;
						}
						if (c.have + b > c.nlen + c.ndist) {
							e.msg = "invalid bit length repeat", c.mode = 30;
							break;
						}
						for (; b--;) c.lens[c.have++] = j;
					}
				}
				if (c.mode === 30) break;
				if (c.lens[256] === 0) {
					e.msg = "invalid code -- missing end-of-block", c.mode = 30;
					break;
				}
				if (c.lenbits = 9, P = { bits: c.lenbits }, M = a(1, c.lens, 0, c.nlen, c.lencode, 0, c.work, P), c.lenbits = P.bits, M) {
					e.msg = "invalid literal/lengths set", c.mode = 30;
					break;
				}
				if (c.distbits = 6, c.distcode = c.distdyn, P = { bits: c.distbits }, M = a(2, c.lens, c.nlen, c.ndist, c.distcode, 0, c.work, P), c.distbits = P.bits, M) {
					e.msg = "invalid distances set", c.mode = 30;
					break;
				}
				if (c.mode = 20, s === 6) break e;
			case 20: c.mode = 21;
			case 21:
				if (p >= 6 && m >= 258) {
					e.next_out = f, e.avail_out = m, e.next_in = d, e.avail_in = p, c.hold = h, c.bits = g, i(e, y), f = e.next_out, u = e.output, m = e.avail_out, d = e.next_in, l = e.input, p = e.avail_in, h = c.hold, g = c.bits, c.mode === 12 && (c.back = -1);
					break;
				}
				for (c.back = 0; w = c.lencode[h & (1 << c.lenbits) - 1], T = w >>> 24, E = w >>> 16 & 255, D = w & 65535, !(T <= g);) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if (E && !(E & 240)) {
					for (O = T, k = E, A = D; w = c.lencode[A + ((h & (1 << O + k) - 1) >> O)], T = w >>> 24, E = w >>> 16 & 255, D = w & 65535, !(O + T <= g);) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					h >>>= O, g -= O, c.back += O;
				}
				if (h >>>= T, g -= T, c.back += T, c.length = D, E === 0) {
					c.mode = 26;
					break;
				}
				if (E & 32) {
					c.back = -1, c.mode = 12;
					break;
				}
				if (E & 64) {
					e.msg = "invalid literal/length code", c.mode = 30;
					break;
				}
				c.extra = E & 15, c.mode = 22;
			case 22:
				if (c.extra) {
					for (F = c.extra; g < F;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					c.length += h & (1 << c.extra) - 1, h >>>= c.extra, g -= c.extra, c.back += c.extra;
				}
				c.was = c.length, c.mode = 23;
			case 23:
				for (; w = c.distcode[h & (1 << c.distbits) - 1], T = w >>> 24, E = w >>> 16 & 255, D = w & 65535, !(T <= g);) {
					if (p === 0) break e;
					p--, h += l[d++] << g, g += 8;
				}
				if (!(E & 240)) {
					for (O = T, k = E, A = D; w = c.distcode[A + ((h & (1 << O + k) - 1) >> O)], T = w >>> 24, E = w >>> 16 & 255, D = w & 65535, !(O + T <= g);) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					h >>>= O, g -= O, c.back += O;
				}
				if (h >>>= T, g -= T, c.back += T, E & 64) {
					e.msg = "invalid distance code", c.mode = 30;
					break;
				}
				c.offset = D, c.extra = E & 15, c.mode = 24;
			case 24:
				if (c.extra) {
					for (F = c.extra; g < F;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					c.offset += h & (1 << c.extra) - 1, h >>>= c.extra, g -= c.extra, c.back += c.extra;
				}
				if (c.offset > c.dmax) {
					e.msg = "invalid distance too far back", c.mode = 30;
					break;
				}
				c.mode = 25;
			case 25:
				if (m === 0) break e;
				if (b = y - m, c.offset > b) {
					if ((b = c.offset - b) > c.whave && c.sane) {
						e.msg = "invalid distance too far back", c.mode = 30;
						break;
					}
					b > c.wnext ? (b -= c.wnext, S = c.wsize - b) : S = c.wnext - b, b > c.length && (b = c.length), C = c.window;
				} else C = u, S = f - c.offset, b = c.length;
				b > m && (b = m), m -= b, c.length -= b;
				do
					u[f++] = C[S++];
				while (--b);
				c.length === 0 && (c.mode = 21);
				break;
			case 26:
				if (m === 0) break e;
				u[f++] = c.length, m--, c.mode = 21;
				break;
			case 27:
				if (c.wrap) {
					for (; g < 32;) {
						if (p === 0) break e;
						p--, h |= l[d++] << g, g += 8;
					}
					if (y -= m, e.total_out += y, c.total += y, y && (e.adler = c.check = c.flags ? r(c.check, u, y, f - y) : n(c.check, u, y, f - y)), y = m, (c.flags ? h : o(h)) !== c.check) {
						e.msg = "incorrect data check", c.mode = 30;
						break;
					}
					g = h = 0;
				}
				c.mode = 28;
			case 28:
				if (c.wrap && c.flags) {
					for (; g < 32;) {
						if (p === 0) break e;
						p--, h += l[d++] << g, g += 8;
					}
					if (h !== (c.total | 0)) {
						e.msg = "incorrect length check", c.mode = 30;
						break;
					}
					g = h = 0;
				}
				c.mode = 29;
			case 29:
				M = 1;
				break e;
			case 30:
				M = -3;
				break e;
			case 31: return -4;
			default: return -2;
		}
		return e.next_out = f, e.avail_out = m, e.next_in = d, e.avail_in = p, c.hold = h, c.bits = g, (c.wsize || y !== e.avail_out && c.mode < 30 && (c.mode < 27 || s !== 4)) && x(e, e.output, e.next_out, y - e.avail_out) ? (c.mode = 31, -4) : (_ -= e.avail_in, y -= e.avail_out, e.total_in += _, e.total_out += y, c.total += y, c.wrap && y && (e.adler = c.check = c.flags ? r(c.check, u, y, e.next_out - y) : n(c.check, u, y, e.next_out - y)), e.data_type = c.bits + (c.last ? 64 : 0) + (c.mode === 12 ? 128 : 0) + (c.mode === 20 || c.mode === 15 ? 256 : 0), (_ === 0 && y === 0 || s === 4) && M === 0 && (M = -5), M);
	}, e.inflateEnd = function(e) {
		if (!e || !e.state) return -2;
		var t = e.state;
		return t.window &&= null, e.state = null, 0;
	}, e.inflateGetHeader = function(e, t) {
		var n;
		return !e || !e.state || !((n = e.state).wrap & 2) ? -2 : (n.head = t, t.done = !1, 0);
	}, e.inflateSetDictionary = function(e, t) {
		var r = t.length, i, a;
		return !e || !e.state || (i = e.state).wrap !== 0 && i.mode !== 11 ? -2 : i.mode === 11 && (a = 1, (a = n(a, t, r, 0)) !== i.check) ? -3 : x(e, t, r, r) ? (i.mode = 31, -4) : (i.havedict = 1, 0);
	}, e.inflateInfo = "pako inflate (from Nodeca project)";
})), 
// node_modules/pako/lib/zlib/constants.js
S = /* @__PURE__ */ e(((e, t) => {
	t.exports = {
		Z_NO_FLUSH: 0,
		Z_PARTIAL_FLUSH: 1,
		Z_SYNC_FLUSH: 2,
		Z_FULL_FLUSH: 3,
		Z_FINISH: 4,
		Z_BLOCK: 5,
		Z_TREES: 6,
		Z_OK: 0,
		Z_STREAM_END: 1,
		Z_NEED_DICT: 2,
		Z_ERRNO: -1,
		Z_STREAM_ERROR: -2,
		Z_DATA_ERROR: -3,
		Z_BUF_ERROR: -5,
		Z_NO_COMPRESSION: 0,
		Z_BEST_SPEED: 1,
		Z_BEST_COMPRESSION: 9,
		Z_DEFAULT_COMPRESSION: -1,
		Z_FILTERED: 1,
		Z_HUFFMAN_ONLY: 2,
		Z_RLE: 3,
		Z_FIXED: 4,
		Z_DEFAULT_STRATEGY: 0,
		Z_BINARY: 0,
		Z_TEXT: 1,
		Z_UNKNOWN: 2,
		Z_DEFLATED: 8
	};
})), 
// node_modules/pako/lib/zlib/gzheader.js
C = /* @__PURE__ */ e(((e, t) => {
	t.exports = function() {
		this.text = 0, this.time = 0, this.xflags = 0, this.os = 0, this.extra = null, this.extra_len = 0, this.name = "", this.comment = "", this.hcrc = 0, this.done = !1;
	};
})), 
// node_modules/pako/lib/inflate.js
w = /* @__PURE__ */ e(((e) => {
	var t = x(), n = u(), r = g(), i = S(), a = m(), o = _(), s = C(), c = Object.prototype.toString;
	function l(e) {
		if (!(this instanceof l)) return new l(e);
		this.options = n.assign({
			chunkSize: 16384,
			windowBits: 0,
			to: ""
		}, e || {});
		var u = this.options;
		u.raw && u.windowBits >= 0 && u.windowBits < 16 && (u.windowBits = -u.windowBits, u.windowBits === 0 && (u.windowBits = -15)), u.windowBits >= 0 && u.windowBits < 16 && !(e && e.windowBits) && (u.windowBits += 32), u.windowBits > 15 && u.windowBits < 48 && (u.windowBits & 15 || (u.windowBits |= 15)), this.err = 0, this.msg = "", this.ended = !1, this.chunks = [], this.strm = new o(), this.strm.avail_out = 0;
		var d = t.inflateInit2(this.strm, u.windowBits);
		if (d !== i.Z_OK || (this.header = new s(), t.inflateGetHeader(this.strm, this.header), u.dictionary && (typeof u.dictionary == "string" ? u.dictionary = r.string2buf(u.dictionary) : c.call(u.dictionary) === "[object ArrayBuffer]" && (u.dictionary = new Uint8Array(u.dictionary)), u.raw && (d = t.inflateSetDictionary(this.strm, u.dictionary)) !== i.Z_OK))) throw Error(a[d]);
	}
	function d(e, t) {
		var n = new l(t);
		if (n.push(e, !0), n.err) throw n.msg || a[n.err];
		return n.result;
	}
	l.prototype.push = function(e, a) {
		var o = this.strm, s = this.options.chunkSize, l = this.options.dictionary, u, d, f, p, m, h = !1;
		if (this.ended) return !1;
		d = a === ~~a ? a : a === !0 ? i.Z_FINISH : i.Z_NO_FLUSH, o.input = typeof e == "string" ? r.binstring2buf(e) : c.call(e) === "[object ArrayBuffer]" ? new Uint8Array(e) : e, o.next_in = 0, o.avail_in = o.input.length;
		do {
			if (o.avail_out === 0 && (o.output = new n.Buf8(s), o.next_out = 0, o.avail_out = s), (u = t.inflate(o, i.Z_NO_FLUSH)) === i.Z_NEED_DICT && l && (u = t.inflateSetDictionary(this.strm, l)), u === i.Z_BUF_ERROR && h === !0 && (u = i.Z_OK, h = !1), u !== i.Z_STREAM_END && u !== i.Z_OK) return this.onEnd(u), this.ended = !0, !1;
			o.next_out && (o.avail_out === 0 || u === i.Z_STREAM_END || o.avail_in === 0 && (d === i.Z_FINISH || d === i.Z_SYNC_FLUSH)) && (this.options.to === "string" ? (f = r.utf8border(o.output, o.next_out), p = o.next_out - f, m = r.buf2string(o.output, f), o.next_out = p, o.avail_out = s - p, p && n.arraySet(o.output, o.output, f, p, 0), this.onData(m)) : this.onData(n.shrinkBuf(o.output, o.next_out))), o.avail_in === 0 && o.avail_out === 0 && (h = !0);
		} while ((o.avail_in > 0 || o.avail_out === 0) && u !== i.Z_STREAM_END);
		return u === i.Z_STREAM_END && (d = i.Z_FINISH), d === i.Z_FINISH ? (u = t.inflateEnd(this.strm), this.onEnd(u), this.ended = !0, u === i.Z_OK) : (d === i.Z_SYNC_FLUSH && (this.onEnd(i.Z_OK), o.avail_out = 0), !0);
	}, l.prototype.onData = function(e) {
		this.chunks.push(e);
	}, l.prototype.onEnd = function(e) {
		e === i.Z_OK && (this.result = this.options.to === "string" ? this.chunks.join("") : n.flattenChunks(this.chunks)), this.chunks = [], this.err = e, this.msg = this.strm.msg;
	}, e.Inflate = l, e.inflate = d, e.inflateRaw = function(e, t) {
		return t ||= {}, t.raw = !0, d(e, t);
	}, e.ungzip = d;
})), 
// node_modules/pako/index.js
T = /* @__PURE__ */ e(((e, t) => {
	var n = u().assign, r = v(), i = w(), a = S(), o = {};
	n(o, r, i, a), t.exports = o;
})), 
// src/utif-globals.ts
n = /* @__PURE__ */ t(T(), 1), r = globalThis;
r.pako ??= n.default, r.window ??= globalThis;
// src/half-float.ts
var O = /* @__PURE__ */ t((/* @__PURE__ */ e(((e, t) => {
	(function() {
		var e = {};
		typeof t == "object" ? t.exports = e : self.UTIF = e;
		function n() {
			(typeof process > "u" || process.env.NODE_ENV == "development") && console.log.apply(console, arguments);
		}
		{
			let t = e, r = typeof l == "function" ? T() : self.pako;
			(function() {
				var e = function() {
					function e(e) {
						this.message = "JPEG error: " + e;
					}
					return e.prototype = /* @__PURE__ */ Error(), e.prototype.name = "JpegError", e.constructor = e, e;
				}();
				function n(e, t) {
					return e[t] << 8 | e[t + 1];
				}
				t.JpegDecoder = function() {
					var t = new Uint8Array([
						0,
						1,
						8,
						16,
						9,
						2,
						3,
						10,
						17,
						24,
						32,
						25,
						18,
						11,
						4,
						5,
						12,
						19,
						26,
						33,
						40,
						48,
						41,
						34,
						27,
						20,
						13,
						6,
						7,
						14,
						21,
						28,
						35,
						42,
						49,
						56,
						57,
						50,
						43,
						36,
						29,
						22,
						15,
						23,
						30,
						37,
						44,
						51,
						58,
						59,
						52,
						45,
						38,
						31,
						39,
						46,
						53,
						60,
						61,
						54,
						47,
						55,
						62,
						63
					]), r = 4017, i = 799, a = 3406, o = 2276, s = 1567, c = 3784, l = 5793, u = 2896;
					function d(e) {
						(e ??= {}).w ?? (e.w = -1), this.V = e.n, this.N = e.w;
					}
					function f(e, t) {
						for (var n = 0, r = [], i, a, o = 16, s; o > 0 && !e[o - 1];) o--;
						r.push({
							children: [],
							index: 0
						});
						var c = r[0];
						for (i = 0; i < o; i++) {
							for (a = 0; a < e[i]; a++) {
								for (c = r.pop(), c.children[c.index] = t[n]; c.index > 0;) c = r.pop();
								for (c.index++, r.push(c); r.length <= i;) r.push(s = {
									children: [],
									index: 0
								}), c.children[c.index] = s.children, c = s;
								n++;
							}
							i + 1 < o && (r.push(s = {
								children: [],
								index: 0
							}), c.children[c.index] = s.children, c = s);
						}
						return r[0].children;
					}
					function p(e, t, n) {
						return 64 * ((e.P + 1) * t + n);
					}
					function m(r, i, a, o, s, c, l, u, d, f) {
						f ??= !1;
						var m = a.m, h = a.Z, g = i, v = 0, y = 0, b = 0, x = 0, S, C = 0, w, T, E, D, O, k, A = 0, j, M, N, P;
						function F() {
							if (y > 0) return y--, v >> y & 1;
							if ((v = r[i++]) === 255) {
								var t = r[i++];
								if (t) {
									if (t === 220 && f) {
										i += 2;
										var o = n(r, i);
										if (i += 2, o > 0 && o !== a.s) throw new DNLMarkerError("Found DNL marker (0xFFDC) while parsing scan data", o);
									} else if (t === 217) {
										if (f) {
											var s = C * 8;
											if (s > 0 && s < a.s / 10) throw new DNLMarkerError("Found EOI marker (0xFFD9) while parsing scan data, possibly caused by incorrect `scanLines` parameter", s);
										}
										throw new EOIMarkerError("Found EOI marker (0xFFD9) while parsing scan data");
									}
									throw new e("unexpected marker");
								}
							}
							return y = 7, v >>> 7;
						}
						function I(t) {
							for (var n = t;;) {
								switch (typeof (n = n[F()])) {
									case "number": return n;
									case "object": continue;
								}
								throw new e("invalid huffman sequence");
							}
						}
						function L(e) {
							for (var t = 0; e > 0;) t = t << 1 | F(), e--;
							return t;
						}
						function R(e) {
							if (e === 1) return F() === 1 ? 1 : -1;
							var t = L(e);
							return t >= 1 << e - 1 ? t : t + (-1 << e) + 1;
						}
						function z(e, t, n, r, i) {
							var a = n / m | 0, o = n % m;
							C = a * e.A + r;
							var s = o * e.h + i;
							t(e, p(e, C, s));
						}
						function B(e, t, n) {
							C = n / e.P | 0;
							var r = n % e.P;
							t(e, p(e, C, r));
						}
						var V = o.length;
						for (k = h ? c === 0 ? u === 0 ? function(e, t) {
							var n = I(e.J), r = n === 0 ? 0 : R(n) << d;
							e.D[t] = e.Q += r;
						} : function(e, t) {
							e.D[t] |= F() << d;
						} : u === 0 ? function(e, n) {
							if (b > 0) b--;
							else for (var r = c, i = l; r <= i;) {
								var a = I(e.i), o = a & 15, s = a >> 4;
								if (o === 0) {
									if (s < 15) {
										b = L(s) + (1 << s) - 1;
										break;
									}
									r += 16;
								} else {
									r += s;
									var u = t[r];
									e.D[n + u] = R(o) * (1 << d), r++;
								}
							}
						} : function(n, r) {
							for (var i = c, a = l, o = 0, s, u; i <= a;) {
								var f = r + t[i], p = n.D[f] < 0 ? -1 : 1;
								switch (x) {
									case 0:
										if (u = I(n.i), s = u & 15, o = u >> 4, s === 0) o < 15 ? (b = L(o) + (1 << o), x = 4) : (o = 16, x = 1);
										else {
											if (s !== 1) throw new e("invalid ACn encoding");
											S = R(s), x = o ? 2 : 3;
										}
										continue;
									case 1:
									case 2:
										n.D[f] ? n.D[f] += p * (F() << d) : --o === 0 && (x = x === 2 ? 3 : 0);
										break;
									case 3:
										n.D[f] ? n.D[f] += p * (F() << d) : (n.D[f] = S << d, x = 0);
										break;
									case 4: n.D[f] && (n.D[f] += p * (F() << d));
								}
								i++;
							}
							x === 4 && --b === 0 && (x = 0);
						} : function(e, n) {
							var r = I(e.J), i = r === 0 ? 0 : R(r), a = 1;
							for (e.D[n] = e.Q += i; a < 64;) {
								var o = I(e.i), s = o & 15, c = o >> 4;
								if (s === 0) {
									if (c < 15) break;
									a += 16;
								} else {
									a += c;
									var l = t[a];
									e.D[n + l] = R(s), a++;
								}
							}
						}, M = V === 1 ? o[0].P * o[0].c : m * a.R; A <= M;) {
							var H = s ? Math.min(M - A, s) : M;
							if (H > 0) {
								for (T = 0; T < V; T++) o[T].Q = 0;
								if (b = 0, V === 1) for (w = o[0], O = 0; O < H; O++) B(w, k, A), A++;
								else for (O = 0; O < H; O++) {
									for (T = 0; T < V; T++) for (w = o[T], N = w.h, P = w.A, E = 0; E < P; E++) for (D = 0; D < N; D++) z(w, k, A, E, D);
									A++;
								}
							}
							if (y = 0, !(j = _(r, i))) break;
							if (j.u && (i = j.offset), j.M >= 65488 && j.M <= 65495) i += 2;
							else break;
						}
						return i - g;
					}
					function h(t, n, d) {
						var f = t.$, p = t.D, m, h, g, _, v, y, b, x, S, C, w, T, E, D, O, k, A;
						if (!f) throw new e("missing required Quantization Table.");
						for (var j = 0; j < 64; j += 8) S = p[n + j], C = p[n + j + 1], w = p[n + j + 2], T = p[n + j + 3], E = p[n + j + 4], D = p[n + j + 5], O = p[n + j + 6], k = p[n + j + 7], S *= f[j], (C | w | T | E | D | O | k) === 0 ? (A = l * S + 512 >> 10, d[j] = A, d[j + 1] = A, d[j + 2] = A, d[j + 3] = A, d[j + 4] = A, d[j + 5] = A, d[j + 6] = A, d[j + 7] = A) : (C *= f[j + 1], w *= f[j + 2], T *= f[j + 3], E *= f[j + 4], D *= f[j + 5], O *= f[j + 6], k *= f[j + 7], m = l * S + 128 >> 8, h = l * E + 128 >> 8, g = w, _ = O, v = u * (C - k) + 128 >> 8, x = u * (C + k) + 128 >> 8, y = T << 4, b = D << 4, m = m + h + 1 >> 1, h = m - h, A = g * c + _ * s + 128 >> 8, g = g * s - _ * c + 128 >> 8, _ = A, v = v + b + 1 >> 1, b = v - b, x = x + y + 1 >> 1, y = x - y, m = m + _ + 1 >> 1, _ = m - _, h = h + g + 1 >> 1, g = h - g, A = v * o + x * a + 2048 >> 12, v = v * a - x * o + 2048 >> 12, x = A, A = y * i + b * r + 2048 >> 12, y = y * r - b * i + 2048 >> 12, b = A, d[j] = m + x, d[j + 7] = m - x, d[j + 1] = h + b, d[j + 6] = h - b, d[j + 2] = g + y, d[j + 5] = g - y, d[j + 3] = _ + v, d[j + 4] = _ - v);
						for (var M = 0; M < 8; ++M) S = d[M], C = d[M + 8], w = d[M + 16], T = d[M + 24], E = d[M + 32], D = d[M + 40], O = d[M + 48], k = d[M + 56], (C | w | T | E | D | O | k) === 0 ? (A = l * S + 8192 >> 14, A = A < -2040 ? 0 : A >= 2024 ? 255 : A + 2056 >> 4, p[n + M] = A, p[n + M + 8] = A, p[n + M + 16] = A, p[n + M + 24] = A, p[n + M + 32] = A, p[n + M + 40] = A, p[n + M + 48] = A, p[n + M + 56] = A) : (m = l * S + 2048 >> 12, h = l * E + 2048 >> 12, g = w, _ = O, v = u * (C - k) + 2048 >> 12, x = u * (C + k) + 2048 >> 12, y = T, b = D, m = (m + h + 1 >> 1) + 4112, h = m - h, A = g * c + _ * s + 2048 >> 12, g = g * s - _ * c + 2048 >> 12, _ = A, v = v + b + 1 >> 1, b = v - b, x = x + y + 1 >> 1, y = x - y, m = m + _ + 1 >> 1, _ = m - _, h = h + g + 1 >> 1, g = h - g, A = v * o + x * a + 2048 >> 12, v = v * a - x * o + 2048 >> 12, x = A, A = y * i + b * r + 2048 >> 12, y = y * r - b * i + 2048 >> 12, b = A, S = m + x, k = m - x, C = h + b, O = h - b, w = g + y, D = g - y, T = _ + v, E = _ - v, S < 16 ? S = 0 : S >= 4080 ? S = 255 : S >>= 4, C < 16 ? C = 0 : C >= 4080 ? C = 255 : C >>= 4, w < 16 ? w = 0 : w >= 4080 ? w = 255 : w >>= 4, T < 16 ? T = 0 : T >= 4080 ? T = 255 : T >>= 4, E < 16 ? E = 0 : E >= 4080 ? E = 255 : E >>= 4, D < 16 ? D = 0 : D >= 4080 ? D = 255 : D >>= 4, O < 16 ? O = 0 : O >= 4080 ? O = 255 : O >>= 4, k < 16 ? k = 0 : k >= 4080 ? k = 255 : k >>= 4, p[n + M] = S, p[n + M + 8] = C, p[n + M + 16] = w, p[n + M + 24] = T, p[n + M + 32] = E, p[n + M + 40] = D, p[n + M + 48] = O, p[n + M + 56] = k);
					}
					function g(e, t) {
						for (var n = t.P, r = t.c, i = /* @__PURE__ */ new Int16Array(64), a = 0; a < r; a++) for (var o = 0; o < n; o++) h(t, p(t, a, o), i);
						return t.D;
					}
					function _(e, t, r) {
						r ??= t;
						var i = e.length - 1, a = r < t ? r : t;
						if (t >= i) return null;
						var o = n(e, t);
						if (o >= 65472 && o <= 65534) return {
							u: null,
							M: o,
							offset: t
						};
						for (var s = n(e, a); !(s >= 65472 && s <= 65534);) {
							if (++a >= i) return null;
							s = n(e, a);
						}
						return {
							u: o.toString(16),
							M: s,
							offset: a
						};
					}
					return d.prototype = {
						parse(r, i) {
							i ??= {};
							var a = i.F, o = 0, s = null, c = null, l, u, d = 0;
							function p() {
								var e = n(r, o);
								o += 2;
								var t = o + e - 2, i = _(r, t, o);
								i && i.u && (t = i.offset);
								var a = r.subarray(o, t);
								return o += a.length, a;
							}
							function h(e) {
								for (var t = Math.ceil(e.o / 8 / e.X), n = Math.ceil(e.s / 8 / e.B), r = 0; r < e.W.length; r++) {
									W = e.W[r];
									var i = Math.ceil(Math.ceil(e.o / 8) * W.h / e.X), a = Math.ceil(Math.ceil(e.s / 8) * W.A / e.B), o = t * W.h, s = 64 * (n * W.A) * (o + 1);
									W.D = new Int16Array(s), W.P = i, W.c = a;
								}
								e.m = t, e.R = n;
							}
							var v = [], y = [], b = [], x = n(r, o);
							if (o += 2, x !== 65496) throw new e("SOI not found");
							x = n(r, o), o += 2;
							e: for (; x !== 65497;) {
								var S, C, w;
								switch (x) {
									case 65504:
									case 65505:
									case 65506:
									case 65507:
									case 65508:
									case 65509:
									case 65510:
									case 65511:
									case 65512:
									case 65513:
									case 65514:
									case 65515:
									case 65516:
									case 65517:
									case 65518:
									case 65519:
									case 65534:
										var T = p();
										x === 65504 && T[0] === 74 && T[1] === 70 && T[2] === 73 && T[3] === 70 && T[4] === 0 && (s = {
											version: {
												d: T[5],
												T: T[6]
											},
											K: T[7],
											j: T[8] << 8 | T[9],
											H: T[10] << 8 | T[11],
											S: T[12],
											I: T[13],
											C: T.subarray(14, 14 + 3 * T[12] * T[13])
										}), x === 65518 && T[0] === 65 && T[1] === 100 && T[2] === 111 && T[3] === 98 && T[4] === 101 && (c = {
											version: T[5] << 8 | T[6],
											k: T[7] << 8 | T[8],
											q: T[9] << 8 | T[10],
											a: T[11]
										});
										break;
									case 65499:
										var E = n(r, o);
										o += 2;
										for (var D = E + o - 2; o < D;) {
											var O = r[o++], k = /* @__PURE__ */ new Uint16Array(64);
											if (!(O >> 4)) for (C = 0; C < 64; C++) k[t[C]] = r[o++];
											else if (O >> 4 == 1) for (C = 0; C < 64; C++) k[t[C]] = n(r, o), o += 2;
											else throw new e("DQT - invalid table spec");
											v[O & 15] = k;
										}
										break;
									case 65472:
									case 65473:
									case 65474:
										if (l) throw new e("Only single frame JPEGs supported");
										o += 2, l = {}, l.G = x === 65473, l.Z = x === 65474, l.precision = r[o++];
										var A = n(r, o), j, M = 0, N = 0;
										o += 2, l.s = a || A, l.o = n(r, o), o += 2, l.W = [], l._ = {};
										var P = r[o++];
										for (S = 0; S < P; S++) {
											j = r[o];
											var F = r[o + 1] >> 4, I = r[o + 1] & 15;
											M < F && (M = F), N < I && (N = I);
											var L = r[o + 2];
											w = l.W.push({
												h: F,
												A: I,
												L,
												$: null
											}), l._[j] = w - 1, o += 3;
										}
										l.X = M, l.B = N, h(l);
										break;
									case 65476:
										var R = n(r, o);
										for (o += 2, S = 2; S < R;) {
											var z = r[o++], B = /* @__PURE__ */ new Uint8Array(16), V = 0;
											for (C = 0; C < 16; C++, o++) V += B[C] = r[o];
											var H = new Uint8Array(V);
											for (C = 0; C < V; C++, o++) H[C] = r[o];
											S += 17 + V, (z >> 4 ? y : b)[z & 15] = f(B, H);
										}
										break;
									case 65501:
										o += 2, u = n(r, o), o += 2;
										break;
									case 65498:
										var U = ++d === 1 && !a, W;
										o += 2;
										var G = r[o++], K = [];
										for (S = 0; S < G; S++) {
											var q = r[o++], ee = l._[q];
											W = l.W[ee], W.index = q;
											var te = r[o++];
											W.J = b[te >> 4], W.i = y[te & 15], K.push(W);
										}
										var J = r[o++], Y = r[o++], X = r[o++];
										try {
											var ne = m(r, o, l, K, u, J, Y, X >> 4, X & 15, U);
											o += ne;
										} catch (e) {
											if (e instanceof DNLMarkerError) return this.parse(r, { F: e.s });
											if (e instanceof EOIMarkerError) break e;
											throw e;
										}
										break;
									case 65500:
										o += 4;
										break;
									case 65535:
										r[o] !== 255 && o--;
										break;
									default:
										var Z = _(r, o - 2, o - 3);
										if (Z && Z.u) {
											o = Z.offset;
											break;
										}
										if (o >= r.length - 1) break e;
										throw new e("JpegImage.parse - unknown marker: " + x.toString(16));
								}
								x = n(r, o), o += 2;
							}
							for (this.width = l.o, this.height = l.s, this.g = s, this.b = c, this.W = [], S = 0; S < l.W.length; S++) {
								W = l.W[S];
								var re = v[W.L];
								re && (W.$ = re), this.W.push({
									index: W.index,
									e: g(l, W),
									l: W.h / l.X,
									t: W.A / l.B,
									P: W.P,
									c: W.c
								});
							}
							this.p = this.W.length;
						},
						Y(e, t, n) {
							n ??= !1;
							var r = this.width / e, i = this.height / t, a, o, s, c, l, u, d, f, p, m, h = 0, g, _ = this.W.length, v = e * t * _, y = new Uint8ClampedArray(v), b = new Uint32Array(e), x = 0xfffffff8, S;
							for (d = 0; d < _; d++) {
								if (a = this.W[d], o = a.l * r, s = a.t * i, h = d, g = a.e, c = a.P + 1 << 3, o !== S) {
									for (l = 0; l < e; l++) f = 0 | l * o, b[l] = (f & x) << 3 | f & 7;
									S = o;
								}
								for (u = 0; u < t; u++) for (f = 0 | u * s, m = c * (f & x) | (f & 7) << 3, l = 0; l < e; l++) y[h] = g[m + b[l]], h += _;
							}
							var C = this.V;
							if (!n && _ === 4 && !C && (C = new Int32Array([
								-256,
								255,
								-256,
								255,
								-256,
								255,
								-256,
								255
							])), C) for (d = 0; d < v;) for (p = f = 0; f < _; f++, d++, p += 2) y[d] = (y[d] * C[p] >> 8) + C[p + 1];
							return y;
						},
						get f() {
							return this.b ? !!this.b.a : this.p === 3 ? !(this.N === 0 || this.W[0].index === 82 && this.W[1].index === 71 && this.W[2].index === 66) : this.N === 1;
						},
						z: function(e) {
							for (var t, n, r, i = 0, a = e.length; i < a; i += 3) t = e[i], n = e[i + 1], r = e[i + 2], e[i] = t - 179.456 + 1.402 * r, e[i + 1] = t + 135.459 - .344 * n - .714 * r, e[i + 2] = t - 226.816 + 1.772 * n;
							return e;
						},
						O: function(e) {
							for (var t, n, r, i, a = 0, o = 0, s = e.length; o < s; o += 4) t = e[o], n = e[o + 1], r = e[o + 2], i = e[o + 3], e[a++] = -122.67195406894 + n * (-660635669420364e-19 * n + .000437130475926232 * r - 54080610064599e-18 * t + .00048449797120281 * i - .154362151871126) + r * (-.000957964378445773 * r + .000817076911346625 * t - .00477271405408747 * i + 1.53380253221734) + t * (.000961250184130688 * t - .00266257332283933 * i + .48357088451265) + i * (-.000336197177618394 * i + .484791561490776), e[a++] = 107.268039397724 + n * (219927104525741e-19 * n - .000640992018297945 * r + .000659397001245577 * t + .000426105652938837 * i - .176491792462875) + r * (-.000778269941513683 * r + .00130872261408275 * t + .000770482631801132 * i - .151051492775562) + t * (.00126935368114843 * t - .00265090189010898 * i + .25802910206845) + i * (-.000318913117588328 * i - .213742400323665), e[a++] = -20.810012546947 + n * (-.000570115196973677 * n - 263409051004589e-19 * r + .0020741088115012 * t - .00288260236853442 * i + .814272968359295) + r * (-153496057440975e-19 * r - .000132689043961446 * t + .000560833691242812 * i - .195152027534049) + t * (.00174418132927582 * t - .00255243321439347 * i + .116935020465145) + i * (-.000343531996510555 * i + .24165260232407);
							return e.subarray(0, a);
						},
						r: function(e) {
							for (var t, n, r, i = 0, a = e.length; i < a; i += 4) t = e[i], n = e[i + 1], r = e[i + 2], e[i] = 434.456 - t - 1.402 * r, e[i + 1] = 119.541 - t + .344 * n + .714 * r, e[i + 2] = 481.816 - t - 1.772 * n;
							return e;
						},
						U: function(e) {
							for (var t, n, r, i, a = 0, o = 0, s = e.length; o < s; o += 4) t = e[o], n = e[o + 1], r = e[o + 2], i = e[o + 3], e[a++] = 255 + t * (-6747147073602441e-20 * t + .0008379262121013727 * n + .0002894718188643294 * r + .003264231057537806 * i - 1.1185611867203937) + n * (26374107616089405e-21 * n - 8626949158638572e-20 * r - .0002748769067499491 * i - .02155688794978967) + r * (-3878099212869363e-20 * r - .0003267808279485286 * i + .0686742238595345) - i * (.0003361971776183937 * i + .7430659151342254), e[a++] = 255 + t * (.00013596372813588848 * t + .000924537132573585 * n + .00010567359618683593 * r + .0004791864687436512 * i - .3109689587515875) + n * (-.00023545346108370344 * n + .0002702845253534714 * r + .0020200308977307156 * i - .7488052167015494) + r * (6834815998235662e-20 * r + .00015168452363460973 * i - .09751927774728933) - i * (.0003189131175883281 * i + .7364883807733168), e[a++] = 255 + t * (13598650411385307e-21 * t + .00012423956175490851 * n + .0004751985097583589 * r - 36729317476630422e-22 * i - .05562186980264034) + n * (.00016141380598724676 * n + .0009692239130725186 * r + .0007782692450036253 * i - .44015232367526463) + r * (5.068882914068769e-7 * r + .0017778369011375071 * i - .7591454649749609) - i * (.0003435319965105553 * i + .7063770186160144);
							return e.subarray(0, a);
						},
						getData: function(t) {
							var n = t.width, r = t.height, i = t.forceRGB, a = t.isSourcePDF;
							if (this.p > 4) throw new e("Unsupported color mode");
							var o = this.Y(n, r, a);
							if (this.p === 1 && i) {
								for (var s = o.length, c = new Uint8ClampedArray(s * 3), l = 0, u = 0; u < s; u++) {
									var d = o[u];
									c[l++] = d, c[l++] = d, c[l++] = d;
								}
								return c;
							}
							if (this.p === 3 && this.f) return this.z(o);
							if (this.p === 4) {
								if (this.f) return i ? this.O(o) : this.r(o);
								if (i) return this.U(o);
							}
							return o;
						}
					}, d;
				}();
			})(), t.encodeImage = function(e, n, r, i) {
				var a = {
					t256: [n],
					t257: [r],
					t258: [
						8,
						8,
						8,
						8
					],
					t259: [1],
					t262: [2],
					t273: [1e3],
					t277: [4],
					t278: [r],
					t279: [n * r * 4],
					t282: [[72, 1]],
					t283: [[72, 1]],
					t284: [1],
					t286: [[0, 1]],
					t287: [[0, 1]],
					t296: [1],
					t305: ["Photopea (UTIF.js)"],
					t338: [1]
				};
				if (i) for (var o in i) a[o] = i[o];
				for (var s = new Uint8Array(t.encode([a])), c = new Uint8Array(e), l = new Uint8Array(1e3 + n * r * 4), o = 0; o < s.length; o++) l[o] = s[o];
				for (var o = 0; o < c.length; o++) l[1e3 + o] = c[o];
				return l.buffer;
			}, t.encode = function(e) {
				var n = /* @__PURE__ */ new Uint8Array(2e4), r = 4, i = t._binBE;
				n[0] = n[1] = 77, i.writeUshort(n, 2, 42);
				var a = 8;
				i.writeUint(n, r, a), r += 4;
				for (var o = 0; o < e.length; o++) {
					var s = t._writeIFD(i, t._types.basic, n, a, e[o]);
					a = s[1], o < e.length - 1 && (a & 3 && (a += 4 - (a & 3)), i.writeUint(n, s[0], a));
				}
				return n.slice(0, a).buffer;
			}, t.decode = function(e, r) {
				r ??= {
					parseMN: !0,
					debug: !1
				};
				var i = new Uint8Array(e), a = 0, o = t._binBE.readASCII(i, a, 2);
				a += 2;
				var s = o == "II" ? t._binLE : t._binBE;
				s.readUshort(i, a), a += 2;
				var c = s.readUint(i, a);
				a += 4;
				for (var l = [];;) {
					var u = s.readUshort(i, c), d = s.readUshort(i, c + 4);
					if (u != 0 && (d < 1 || 13 < d)) {
						n("error in TIFF");
						break;
					}
					if (t._readIFD(s, i, c, l, 0, r), (c = s.readUint(i, c + 2 + u * 12)) == 0) break;
				}
				return l;
			}, t.decodeImage = function(e, r, i) {
				if (!r.data) {
					var a = new Uint8Array(e), o = t._binBE.readASCII(a, 0, 2);
					if (r.t256 != null) {
						r.isLE = o == "II", r.width = r.t256[0], r.height = r.t257[0];
						var s = r.t259 ? r.t259[0] : 1, c = r.t266 ? r.t266[0] : 1;
						r.t284 && r.t284[0] == 2 && n("PlanarConfiguration 2 should not be used!"), s == 7 && r.t258 && r.t258.length > 3 && (r.t258 = r.t258.slice(0, 3));
						var l = r.t277 ? r.t277[0] : 1, u = (r.t258 ? r.t258[0] : 1) * l;
						s == 1 && r.t279 != null && r.t278 && r.t262[0] == 32803 && (u = Math.round(r.t279[0] * 8 / (r.width * r.t278[0]))), r.t50885 && r.t50885[0] == 4 && (u = r.t258[0] * 3);
						var d = Math.ceil(r.width * u / 8) * 8, f = r.t273;
						(f == null || r.t322) && (f = r.t324);
						var p = r.t279;
						s == 1 && f.length == 1 && (p = [r.height * (d >>> 3)]), (p == null || r.t322) && (p = r.t325);
						var m = new Uint8Array(r.height * (d >>> 3)), h = 0;
						if (r.t322 != null) {
							var g = r.t322[0], _ = r.t323[0], v = Math.floor((r.width + g - 1) / g), y = Math.floor((r.height + _ - 1) / _), b = new Uint8Array(Math.ceil(g * _ * u / 8) | 0);
							console.log("====", v, y);
							for (var x = 0; x < y; x++) for (var S = 0; S < v; S++) {
								var C = x * v + S;
								b.fill(0), t.decode._decompress(r, i, a, f[C], p[C], s, b, 0, c, g, _), s == 6 ? m = b : t._copyTile(b, Math.ceil(g * u / 8) | 0, _, m, Math.ceil(r.width * u / 8) | 0, r.height, Math.ceil(S * g * u / 8) | 0, x * _);
							}
							h = m.length * 8;
						} else {
							if (f == null) return;
							var w = r.t278 ? r.t278[0] : r.height;
							w = Math.min(w, r.height);
							for (var C = 0; C < f.length; C++) t.decode._decompress(r, i, a, f[C], p[C], s, m, Math.ceil(h / 8) | 0, c, r.width, w), h += d * w;
							h = Math.min(h, m.length * 8);
						}
						r.data = new Uint8Array(m.buffer, 0, Math.ceil(h / 8) | 0);
					}
				}
			}, t.decode._decompress = function(e, i, a, o, s, c, l, u, d, f, p) {
				if (e.t271 && e.t271[0] == "Panasonic" && e.t45 && e.t45[0] == 6 && (c = 34316), c == 1) for (var m = 0; m < s; m++) l[u + m] = a[o + m];
				else if (c == 2) t.decode._decodeG2(a, o, s, l, u, f, d);
				else if (c == 3) t.decode._decodeG3(a, o, s, l, u, f, d, e.t292 ? (e.t292[0] & 1) == 1 : !1);
				else if (c == 4) t.decode._decodeG4(a, o, s, l, u, f, d);
				else if (c == 5) t.decode._decodeLZW(a, o, s, l, u, 8);
				else if (c == 6) t.decode._decodeOldJPEG(e, a, o, s, l, u);
				else if (c == 7 || c == 34892) t.decode._decodeNewJPEG(e, a, o, s, l, u);
				else if (c == 8 || c == 32946) {
					var h = new Uint8Array(a.buffer, o + 2, s - 6), g = r.inflateRaw(h);
					u + g.length <= l.length && l.set(g, u);
				} else c == 9 ? t.decode._decodeVC5(a, o, s, l, u, e.t33422) : c == 32767 ? t.decode._decodeARW(e, a, o, s, l, u) : c == 32773 ? t.decode._decodePackBits(a, o, s, l, u) : c == 32809 ? t.decode._decodeThunder(a, o, s, l, u) : c == 34316 ? t.decode._decodePanasonic(e, a, o, s, l, u) : c == 34713 ? t.decode._decodeNikon(e, i, a, o, s, l, u) : c == 34676 ? t.decode._decodeLogLuv32(e, a, o, s, l, u) : n("Unknown compression", c);
				var _ = e.t258 ? Math.min(32, e.t258[0]) : 1, v = e.t277 ? e.t277[0] : 1, y = _ * v >>> 3, b = Math.ceil(_ * v * f / 8);
				if (_ == 16 && !e.isLE && e.t33422 == null) for (var x = 0; x < p; x++) for (var S = u + x * b, C = 1; C < b; C += 2) {
					var w = l[S + C];
					l[S + C] = l[S + C - 1], l[S + C - 1] = w;
				}
				if (e.t317 && e.t317[0] == 2) for (var x = 0; x < p; x++) {
					var T = u + x * b;
					if (_ == 16) for (var m = y; m < b; m += 2) {
						var E = (l[T + m + 1] << 8 | l[T + m]) + (l[T + m - y + 1] << 8 | l[T + m - y]);
						l[T + m] = E & 255, l[T + m + 1] = E >>> 8 & 255;
					}
					else if (v == 3) for (var m = 3; m < b; m += 3) l[T + m] = l[T + m] + l[T + m - 3] & 255, l[T + m + 1] = l[T + m + 1] + l[T + m - 2] & 255, l[T + m + 2] = l[T + m + 2] + l[T + m - 1] & 255;
					else for (var m = y; m < b; m++) l[T + m] = l[T + m] + l[T + m - y] & 255;
				}
			}, t.decode._decodePanasonic = function(e, t, n, r, i, a) {
				var o = t.buffer, s = e.t2[0], c = e.t3[0], l = e.t10[0], u = e.t45[0], d = 0, f = 0, p = 0, m = 0, h = u == 6 ? /* @__PURE__ */ new Uint32Array(18) : /* @__PURE__ */ new Uint8Array(16), g, _, v, y = [0, 0], b = [0, 0], x, S = 0, C, w, T, E, D = /* @__PURE__ */ new Uint8Array(16384), O = new Uint16Array(i.buffer);
				function k(e) {
					if (p == 0) {
						var t = new Uint8Array(o, n + f + 8184, 8200), r = new Uint8Array(o, n + f, 8184);
						D.set(t), D.set(r, t.length), f += 16384;
					}
					if (u == 5) for (g = 0; g < 16; g++) h[g] = D[p++], p &= 16383;
					else return p = p - e & 131071, m = p >> 3 ^ 16368, (D[m] | D[m + 1] << 8) >> (p & 7) & ~(-1 << e);
				}
				function A(e) {
					return D[p + 15 - e];
				}
				function j() {
					y[0] = 0, y[1] = 0, b[0] = 0, b[1] = 0;
				}
				if (u == 7) throw u;
				if (u == 6) {
					var M = l == 12, N = M ? function() {
						h[0] = A(0) << 4 | A(1) >> 4, h[1] = ((A(1) & 15) << 8 | A(2)) & 4095, h[2] = A(3) >> 6 & 3, h[3] = (A(3) & 63) << 2 | A(4) >> 6, h[4] = (A(4) & 63) << 2 | A(5) >> 6, h[5] = (A(5) & 63) << 2 | A(6) >> 6, h[6] = A(6) >> 4 & 3, h[7] = (A(6) & 15) << 4 | A(7) >> 4, h[8] = (A(7) & 15) << 4 | A(8) >> 4, h[9] = (A(8) & 15) << 4 | A(9) >> 4, h[10] = A(9) >> 2 & 3, h[11] = (A(9) & 3) << 6 | A(10) >> 2, h[12] = (A(10) & 3) << 6 | A(11) >> 2, h[13] = (A(11) & 3) << 6 | A(12) >> 2, h[14] = A(12) & 3, h[15] = A(13), h[16] = A(14), h[17] = A(15), p += 16, m = 0;
					} : function() {
						h[0] = A(0) << 6 | A(1) >> 2, h[1] = ((A(1) & 3) << 12 | A(2) << 4 | A(3) >> 4) & 16383, h[2] = A(3) >> 2 & 3, h[3] = (A(3) & 3) << 8 | A(4), h[4] = A(5) << 2 | A(6) >> 6, h[5] = (A(6) & 63) << 4 | A(7) >> 4, h[6] = A(7) >> 2 & 3, h[7] = (A(7) & 3) << 8 | A(8), h[8] = A(9) << 2 & 1020 | A(10) >> 6, h[9] = (A(10) << 4 | A(11) >> 4) & 1023, h[10] = A(11) >> 2 & 3, h[11] = (A(11) & 3) << 8 | A(12), h[12] = (A(13) << 2 & 1020 | A(14) >> 6) & 1023, h[13] = (A(14) << 4 | A(15) >> 4) & 1023, p += 16, m = 0;
					}, P = M ? 14 : 11, F = M ? 128 : 512, I = M ? 2048 : 8192, L = M ? 16383 : 65535, R = M ? 4095 : 16383, z = s / P, B = z * 16, V = M ? 18 : 14;
					for (w = 0; w < c - 15; w += 16) {
						var H = Math.min(16, c - w), U = B * H;
						for (D = new Uint8Array(o, n + d, U), p = 0, d += U, T = E = 0; E < H; E++, T = 0) {
							S = (w + E) * s;
							for (var W = 0; W < z; W++) for (N(), j(), g = C = v = 0; g < P; g++) {
								if (x = g & 1, g % 3 == 2) {
									var G = m < V ? h[m++] : 0;
									G == 3 && (G = 4), C = F << G, v = 1 << G;
								}
								var K = m < V ? h[m++] : 0;
								y[x] ? (K *= v, C < I && b[x] > C && (K += b[x] - C), b[x] = K) : (y[x] = K, K ? b[x] = K : K = b[x]), O[S + T++] = K - 15 <= L ? K - 15 & L : K + 0x7ffffff1 >> 31 & R;
							}
						}
					}
				} else if (u == 5) {
					var q = l == 12 ? 10 : 9;
					for (w = 0; w < c; w++) for (T = 0; T < s; T += q) k(0), l == 12 ? (O[S++] = ((h[1] & 15) << 8) + h[0], O[S++] = 16 * h[2] + (h[1] >> 4), O[S++] = ((h[4] & 15) << 8) + h[3], O[S++] = 16 * h[5] + (h[4] >> 4), O[S++] = ((h[7] & 15) << 8) + h[6], O[S++] = 16 * h[8] + (h[7] >> 4), O[S++] = ((h[10] & 15) << 8) + h[9], O[S++] = 16 * h[11] + (h[10] >> 4), O[S++] = ((h[13] & 15) << 8) + h[12], O[S++] = 16 * h[14] + (h[13] >> 4)) : l == 14 && (O[S++] = h[0] + ((h[1] & 63) << 8), O[S++] = (h[1] >> 6) + 4 * h[2] + ((h[3] & 15) << 10), O[S++] = (h[3] >> 4) + 16 * h[4] + ((h[5] & 3) << 12), O[S++] = ((h[5] & 252) >> 2) + (h[6] << 6), O[S++] = h[7] + ((h[8] & 63) << 8), O[S++] = (h[8] >> 6) + 4 * h[9] + ((h[10] & 15) << 10), O[S++] = (h[10] >> 4) + 16 * h[11] + ((h[12] & 3) << 12), O[S++] = ((h[12] & 252) >> 2) + (h[13] << 6), O[S++] = h[14] + ((h[15] & 63) << 8));
				} else if (u == 4) for (w = 0; w < c; w++) for (T = 0; T < s; T++) g = T % 14, x = g & 1, g == 0 && j(), g % 3 == 2 && (v = 4 >> 3 - k(2)), b[x] ? (_ = k(8)) != 0 && (y[x] -= 128 << v, (y[x] < 0 || v == 4) && (y[x] &= ~(-1 << v)), y[x] += _ << v) : (b[x] = k(8), (b[x] || g > 11) && (y[x] = b[x] << 4 | k(4))), O[S++] = y[T & 1];
				else throw u;
			}, t.decode._decodeVC5 = function() {
				var e = [
					1,
					0,
					1,
					0,
					2,
					2,
					1,
					1,
					3,
					7,
					1,
					2,
					5,
					25,
					1,
					3,
					6,
					48,
					1,
					4,
					6,
					54,
					1,
					5,
					7,
					111,
					1,
					8,
					7,
					99,
					1,
					6,
					7,
					105,
					12,
					0,
					7,
					107,
					1,
					7,
					8,
					209,
					20,
					0,
					8,
					212,
					1,
					9,
					8,
					220,
					1,
					10,
					9,
					393,
					1,
					11,
					9,
					394,
					32,
					0,
					9,
					416,
					1,
					12,
					9,
					427,
					1,
					13,
					10,
					887,
					1,
					18,
					10,
					784,
					1,
					14,
					10,
					790,
					1,
					15,
					10,
					835,
					60,
					0,
					10,
					852,
					1,
					16,
					10,
					885,
					1,
					17,
					11,
					1571,
					1,
					19,
					11,
					1668,
					1,
					20,
					11,
					1669,
					100,
					0,
					11,
					1707,
					1,
					21,
					11,
					1772,
					1,
					22,
					12,
					3547,
					1,
					29,
					12,
					3164,
					1,
					24,
					12,
					3166,
					1,
					25,
					12,
					3140,
					1,
					23,
					12,
					3413,
					1,
					26,
					12,
					3537,
					1,
					27,
					12,
					3539,
					1,
					28,
					13,
					7093,
					1,
					35,
					13,
					6283,
					1,
					30,
					13,
					6331,
					1,
					31,
					13,
					6335,
					180,
					0,
					13,
					6824,
					1,
					32,
					13,
					7072,
					1,
					33,
					13,
					7077,
					320,
					0,
					13,
					7076,
					1,
					34,
					14,
					12565,
					1,
					36,
					14,
					12661,
					1,
					37,
					14,
					12669,
					1,
					38,
					14,
					13651,
					1,
					39,
					14,
					14184,
					1,
					40,
					15,
					28295,
					1,
					46,
					15,
					28371,
					1,
					47,
					15,
					25320,
					1,
					42,
					15,
					25336,
					1,
					43,
					15,
					25128,
					1,
					41,
					15,
					27300,
					1,
					44,
					15,
					28293,
					1,
					45,
					16,
					50259,
					1,
					48,
					16,
					50643,
					1,
					49,
					16,
					50675,
					1,
					50,
					16,
					56740,
					1,
					53,
					16,
					56584,
					1,
					51,
					16,
					56588,
					1,
					52,
					17,
					113483,
					1,
					61,
					17,
					113482,
					1,
					60,
					17,
					101285,
					1,
					55,
					17,
					101349,
					1,
					56,
					17,
					109205,
					1,
					57,
					17,
					109207,
					1,
					58,
					17,
					100516,
					1,
					54,
					17,
					113171,
					1,
					59,
					18,
					202568,
					1,
					62,
					18,
					202696,
					1,
					63,
					18,
					218408,
					1,
					64,
					18,
					218412,
					1,
					65,
					18,
					226340,
					1,
					66,
					18,
					226356,
					1,
					67,
					18,
					226358,
					1,
					68,
					19,
					402068,
					1,
					69,
					19,
					405138,
					1,
					70,
					19,
					405394,
					1,
					71,
					19,
					436818,
					1,
					72,
					19,
					436826,
					1,
					73,
					19,
					452714,
					1,
					75,
					19,
					452718,
					1,
					76,
					19,
					452682,
					1,
					74,
					20,
					804138,
					1,
					77,
					20,
					810279,
					1,
					78,
					20,
					810790,
					1,
					79,
					20,
					873638,
					1,
					80,
					20,
					873654,
					1,
					81,
					20,
					905366,
					1,
					82,
					20,
					905430,
					1,
					83,
					20,
					905438,
					1,
					84,
					21,
					1608278,
					1,
					85,
					21,
					1620557,
					1,
					86,
					21,
					1621582,
					1,
					87,
					21,
					1621583,
					1,
					88,
					21,
					1747310,
					1,
					89,
					21,
					1810734,
					1,
					90,
					21,
					1810735,
					1,
					91,
					21,
					1810863,
					1,
					92,
					21,
					1810879,
					1,
					93,
					22,
					3621725,
					1,
					99,
					22,
					3621757,
					1,
					100,
					22,
					3241112,
					1,
					94,
					22,
					3494556,
					1,
					95,
					22,
					3494557,
					1,
					96,
					22,
					3494622,
					1,
					97,
					22,
					3494623,
					1,
					98,
					23,
					6482227,
					1,
					102,
					23,
					6433117,
					1,
					101,
					23,
					6989117,
					1,
					103,
					23,
					6989119,
					1,
					105,
					23,
					6989118,
					1,
					104,
					23,
					7243449,
					1,
					106,
					23,
					7243512,
					1,
					107,
					24,
					0xd54a79,
					1,
					111,
					24,
					0xc5d265,
					1,
					109,
					24,
					0xc452b8,
					1,
					108,
					24,
					0xdd0d71,
					1,
					113,
					24,
					0xd54a78,
					1,
					110,
					24,
					0xdd0d70,
					1,
					112,
					24,
					0xdd0df2,
					1,
					114,
					24,
					0xdd0df3,
					1,
					115,
					25,
					25732598,
					1,
					225,
					25,
					25732597,
					1,
					189,
					25,
					25732596,
					1,
					188,
					25,
					25732595,
					1,
					203,
					25,
					25732594,
					1,
					202,
					25,
					25732593,
					1,
					197,
					25,
					25732592,
					1,
					207,
					25,
					25732591,
					1,
					169,
					25,
					25732590,
					1,
					223,
					25,
					25732589,
					1,
					159,
					25,
					25732522,
					1,
					235,
					25,
					25732579,
					1,
					152,
					25,
					25732575,
					1,
					192,
					25,
					25732489,
					1,
					179,
					25,
					25732573,
					1,
					201,
					25,
					25732472,
					1,
					172,
					25,
					25732576,
					1,
					149,
					25,
					25732488,
					1,
					178,
					25,
					25732566,
					1,
					120,
					25,
					25732571,
					1,
					219,
					25,
					25732577,
					1,
					150,
					25,
					25732487,
					1,
					127,
					25,
					25732506,
					1,
					211,
					25,
					25732548,
					1,
					125,
					25,
					25732588,
					1,
					158,
					25,
					25732486,
					1,
					247,
					25,
					25732467,
					1,
					238,
					25,
					25732508,
					1,
					163,
					25,
					25732552,
					1,
					228,
					25,
					25732603,
					1,
					183,
					25,
					25732513,
					1,
					217,
					25,
					25732587,
					1,
					168,
					25,
					25732520,
					1,
					122,
					25,
					25732484,
					1,
					128,
					25,
					25732562,
					1,
					249,
					25,
					25732505,
					1,
					187,
					25,
					25732504,
					1,
					186,
					25,
					25732483,
					1,
					136,
					25,
					25928905,
					1,
					181,
					25,
					25732560,
					1,
					255,
					25,
					25732500,
					1,
					230,
					25,
					25732482,
					1,
					135,
					25,
					25732555,
					1,
					233,
					25,
					25732568,
					1,
					222,
					25,
					25732583,
					1,
					145,
					25,
					25732481,
					1,
					134,
					25,
					25732586,
					1,
					167,
					25,
					25732521,
					1,
					248,
					25,
					25732518,
					1,
					209,
					25,
					25732480,
					1,
					243,
					25,
					25732512,
					1,
					216,
					25,
					25732509,
					1,
					164,
					25,
					25732547,
					1,
					140,
					25,
					25732479,
					1,
					157,
					25,
					25732544,
					1,
					239,
					25,
					25732574,
					1,
					191,
					25,
					25732564,
					1,
					251,
					25,
					25732478,
					1,
					156,
					25,
					25732546,
					1,
					139,
					25,
					25732498,
					1,
					242,
					25,
					25732557,
					1,
					133,
					25,
					25732477,
					1,
					162,
					25,
					25732515,
					1,
					213,
					25,
					25732584,
					1,
					165,
					25,
					25732514,
					1,
					212,
					25,
					25732476,
					1,
					227,
					25,
					25732494,
					1,
					198,
					25,
					25732531,
					1,
					236,
					25,
					25732530,
					1,
					234,
					25,
					25732529,
					1,
					117,
					25,
					25732528,
					1,
					215,
					25,
					25732527,
					1,
					124,
					25,
					25732526,
					1,
					123,
					25,
					25732525,
					1,
					254,
					25,
					25732524,
					1,
					253,
					25,
					25732523,
					1,
					148,
					25,
					25732570,
					1,
					218,
					25,
					25732580,
					1,
					146,
					25,
					25732581,
					1,
					147,
					25,
					25732569,
					1,
					224,
					25,
					25732533,
					1,
					143,
					25,
					25732540,
					1,
					184,
					25,
					25732541,
					1,
					185,
					25,
					25732585,
					1,
					166,
					25,
					25732556,
					1,
					132,
					25,
					25732485,
					1,
					129,
					25,
					25732563,
					1,
					250,
					25,
					25732578,
					1,
					151,
					25,
					25732501,
					1,
					119,
					25,
					25732502,
					1,
					193,
					25,
					25732536,
					1,
					176,
					25,
					25732496,
					1,
					245,
					25,
					25732553,
					1,
					229,
					25,
					25732516,
					1,
					206,
					25,
					25732582,
					1,
					144,
					25,
					25732517,
					1,
					208,
					25,
					25732558,
					1,
					137,
					25,
					25732543,
					1,
					241,
					25,
					25732466,
					1,
					237,
					25,
					25732507,
					1,
					190,
					25,
					25732542,
					1,
					240,
					25,
					25732551,
					1,
					131,
					25,
					25732554,
					1,
					232,
					25,
					25732565,
					1,
					252,
					25,
					25732475,
					1,
					171,
					25,
					25732493,
					1,
					205,
					25,
					25732492,
					1,
					204,
					25,
					25732491,
					1,
					118,
					25,
					25732490,
					1,
					214,
					25,
					25928904,
					1,
					180,
					25,
					25732549,
					1,
					126,
					25,
					25732602,
					1,
					182,
					25,
					25732539,
					1,
					175,
					25,
					25732545,
					1,
					141,
					25,
					25732559,
					1,
					138,
					25,
					25732537,
					1,
					177,
					25,
					25732534,
					1,
					153,
					25,
					25732503,
					1,
					194,
					25,
					25732606,
					1,
					160,
					25,
					25732567,
					1,
					121,
					25,
					25732538,
					1,
					174,
					25,
					25732497,
					1,
					246,
					25,
					25732550,
					1,
					130,
					25,
					25732572,
					1,
					200,
					25,
					25732474,
					1,
					170,
					25,
					25732511,
					1,
					221,
					25,
					25732601,
					1,
					196,
					25,
					25732532,
					1,
					142,
					25,
					25732519,
					1,
					210,
					25,
					25732495,
					1,
					199,
					25,
					25732605,
					1,
					155,
					25,
					25732535,
					1,
					154,
					25,
					25732499,
					1,
					244,
					25,
					25732510,
					1,
					220,
					25,
					25732600,
					1,
					195,
					25,
					25732607,
					1,
					161,
					25,
					25732604,
					1,
					231,
					25,
					25732473,
					1,
					173,
					25,
					25732599,
					1,
					226,
					26,
					51465122,
					1,
					116,
					26,
					51465123,
					0,
					1
				], n, r, i, a = [
					3,
					3,
					3,
					3,
					2,
					2,
					2,
					1,
					1,
					1
				];
				function o(e) {
					var t = e[1], n = e[0][t >>> 3] >>> 7 - (t & 7) & 1;
					return e[1]++, n;
				}
				function s(t, r) {
					if (n == null) {
						n = {};
						for (var i = 0; i < e.length; i += 4) n[e[i + 1]] = e.slice(i, i + 4);
					}
					for (var a = o(t), s = n[a]; s == null;) a = a << 1 | o(t), s = n[a];
					var c = s[3];
					c != 0 && (c = o(t) == 0 ? c : -c), r[0] = s[2], r[1] = c;
				}
				function c(e, t) {
					for (var n = 0; n < t; n++) (e & 1) == 1 && e++, e >>>= 1;
					return e;
				}
				function l(e, t) {
					return e >> t;
				}
				function u(e, t, n, r, i, a) {
					t[n] = l(l(11 * e[i] - 4 * e[i + a] + e[i + a + a] + 4, 3) + e[r], 1), t[n + a] = l(l(5 * e[i] + 4 * e[i + a] - e[i + a + a] + 4, 3) - e[r], 1);
				}
				function d(e, t, n, r, i, a) {
					var o = e[i - a] - e[i + a], s = e[i], c = e[r];
					t[n] = l(l(o + 4, 3) + s + c, 1), t[n + a] = l(l(-o + 4, 3) + s - c, 1);
				}
				function f(e, t, n, r, i, a) {
					t[n] = l(l(5 * e[i] + 4 * e[i - a] - e[i - a - a] + 4, 3) + e[r], 1), t[n + a] = l(l(11 * e[i] - 4 * e[i - a] + e[i - a - a] + 4, 3) - e[r], 1);
				}
				function p(e) {
					return e = e < 0 ? 0 : e > 4095 ? 4095 : e, e = i[e] >>> 2;
				}
				return function(e, n, o, l, m, h) {
					l = new Uint16Array(l.buffer);
					var g = Date.now(), _ = t._binBE, v = n + o, y, b, x, S, C, w, T, E, D, O;
					n += 4;
					for (var k = h[0] == 1; n < v;) {
						var A = _.readShort(e, n), j = _.readUshort(e, n + 2);
						if (n += 4, A == 12) y = j;
						else if (A == 20) b = j;
						else if (A == 21) x = j;
						else if (A == 48) S = j;
						else if (A == 53) C = j;
						else if (A != 35) {
							if (A == 62) w = j;
							else if (A != 101) {
								if (A == 109) T = j;
								else if (A != 84 && A != 106 && A != 107 && A != 108 && A != 102) {
									if (A == 104) E = j;
									else if (A != 105) {
										var M = A < 0 ? -A : A, N = M & 65280, P = 0;
										if (M & 24576 && (M & 8192 ? (P = j & 65535, P += (M & 255) << 16) : P = j & 65535), (M & 24576) == 24576) {
											if (D == null) {
												D = [];
												for (var F = 0; F < 4; F++) D[F] = new Int16Array((b >>> 1) * (x >>> 1));
												O = new Int16Array((b >>> 1) * (x >>> 1)), r = /* @__PURE__ */ new Int16Array(1024);
												for (var F = 0; F < 1024; F++) {
													var I = F - 512, L = Math.abs(I), y = Math.floor(768 * L * L * L / 0xfd02ff) + L;
													r[F] = Math.sign(I) * y;
												}
												i = /* @__PURE__ */ new Uint16Array(4096);
												for (var R = 65535, F = 0; F < 4096; F++) {
													var z = R * (113 ** (F / 4095) - 1) / 112;
													i[F] = Math.min(z, R);
												}
											}
											var B = D[w], V = c(b, 1 + a[S]), H = c(x, 1 + a[S]);
											if (S == 0) for (var U = 0; U < H; U++) for (var W = 0; W < V; W++) {
												var G = n + (U * V + W) * 2;
												B[U * (b >>> 1) + W] = e[G] << 8 | e[G + 1];
											}
											else {
												for (var K = [e, n * 8], q = [], ee = 0, te = V * H, J = [0, 0], Y = 0, j = 0; ee < te;) for (s(K, J), Y = J[0], j = J[1]; Y > 0;) q[ee++] = j, Y--;
												for (var X = (S - 1) % 3, ne = X == 1 ? 0 : V, Z = X == 0 ? 0 : H, U = 0; U < H; U++) for (var re = (U + Z) * (b >>> 1) + ne, ie = U * V, W = 0; W < V; W++) B[re + W] = r[q[ie + W] + 512] * C;
												if (X == 2) {
													for (var E = b >>> 1, ae = V * 2, oe = H * 2, U = 0; U < H; U++) for (var W = 0; W < ae; W++) {
														var F = U * 2 * E + W, Q = U * E + W, se = H * E + Q;
														U == 0 ? u(B, O, F, se, Q, E) : U == H - 1 ? f(B, O, F, se, Q, E) : d(B, O, F, se, Q, E);
													}
													var ce = B;
													B = O, O = ce;
													for (var U = 0; U < oe; U++) for (var W = 0; W < V; W++) {
														var F = U * E + 2 * W, Q = U * E + W, se = V + Q;
														W == 0 ? u(B, O, F, se, Q, 1) : W == V - 1 ? f(B, O, F, se, Q, 1) : d(B, O, F, se, Q, 1);
													}
													var ce = B;
													B = O, O = ce;
													for (var le = [], ue = 2 - ~~((S - 1) / 3), de = 0; de < 3; de++) le[de] = T >> 14 - de * 2 & 3;
													var et = le[ue];
													if (et != 0) for (var U = 0; U < oe; U++) for (var W = 0; W < ae; W++) {
														var F = U * E + W;
														B[F] = B[F] << et;
													}
												}
											}
											if (S == 9 && w == 3) for (var tt = D[0], nt = D[1], rt = D[2], it = D[3], U = 0; U < x; U += 2) for (var W = 0; W < b; W += 2) {
												var $ = U * b + W, G = (U >>> 1) * (b >>> 1) + (W >>> 1), at = tt[G], ot = nt[G] - 2048, st = rt[G] - 2048, ct = it[G] - 2048, lt = (ot << 1) + at, ut = (st << 1) + at, dt = at + ct, en = at - ct;
												k ? (l[$] = p(dt), l[$ + 1] = p(ut), l[$ + b] = p(lt), l[$ + b + 1] = p(en)) : (l[$] = p(lt), l[$ + 1] = p(dt), l[$ + b] = p(en), l[$ + b + 1] = p(ut));
											}
											n += P * 4;
										} else if (M == 16388) n += P * 4;
										else if (N != 8192 && N != 8448 && N != 9216) throw M.toString(16);
									}
								}
							}
						}
					}
					console.log(Date.now() - g);
				};
			}(), t.decode._decodeLogLuv32 = function(e, t, n, r, i, a) {
				for (var o = e.width, s = o * 4, c = 0, l = new Uint8Array(s); c < r;) {
					for (var u = 0; u < s;) {
						var d = t[n + c];
						if (c++, d < 128) {
							for (var f = 0; f < d; f++) l[u + f] = t[n + c + f];
							u += d, c += d;
						} else {
							d -= 126;
							for (var f = 0; f < d; f++) l[u + f] = t[n + c];
							u += d, c++;
						}
					}
					for (var p = 0; p < o; p++) i[a + 0] = l[p], i[a + 1] = l[p + o], i[a + 2] = l[p + o * 2], i[a + 4] = l[p + o * 3], a += 6;
				}
			}, t.decode._ljpeg_diff = function(e, n, r) {
				var i = t.decode._getbithuff, a = i(e, n, r[0], r), o = i(e, n, a, 0);
				return o & 1 << a - 1 || (o -= (1 << a) - 1), o;
			}, t.decode._decodeARW = function(e, n, r, i, a, o) {
				var s = e.t256[0], c = e.t257[0], l = e.t258[0], u = e.isLE ? t._binLE : t._binBE;
				if (s * c != i && s * c * 1.5 != i) {
					c += 8;
					var d = [
						r,
						0,
						0,
						0
					], f = /* @__PURE__ */ new Uint16Array(32770), p = [
						3857,
						3856,
						3599,
						3342,
						3085,
						2828,
						2571,
						2314,
						2057,
						1800,
						1543,
						1286,
						1029,
						772,
						771,
						768,
						514,
						513
					], m, h, g, _, v, y = 0, b = t.decode._ljpeg_diff;
					for (f[0] = 15, g = m = 0; m < 18; m++) for (var x = 32768 >>> (p[m] >>> 8), h = 0; h < x; h++) f[++g] = p[m];
					for (_ = s; _--;) for (v = 0; v < c + 1; v += 2) if (v == c && (v = 1), y += b(n, d, f), v < c) {
						var S = y & 4095;
						t.decode._putsF(a, (v * s + _) * l, S << 16 - l);
					}
				} else if (s * c * 1.5 == i) for (var m = 0; m < i; m += 3) {
					var C = n[r + m + 0], w = n[r + m + 1], T = n[r + m + 2];
					a[o + m] = w << 4 | C >>> 4, a[o + m + 1] = C << 4 | T >>> 4, a[o + m + 2] = T << 4 | w >>> 4;
				}
				else {
					var E = /* @__PURE__ */ new Uint16Array(16), v, _, D, O, k, A, j, M, N, m, P, F = new Uint8Array(s + 1);
					for (v = 0; v < c; v++) {
						for (var I = 0; I < s; I++) F[I] = n[r++];
						for (_ = P = 0; _ < s - 30; P += 16) {
							for (O = 2047 & (D = u.readUint(F, P)), k = 2047 & D >>> 11, A = 15 & D >>> 22, j = 15 & D >>> 26, M = 0; M < 4 && 128 << M <= O - k; M++);
							for (N = 30, m = 0; m < 16; m++) m == A ? E[m] = O : m == j ? E[m] = k : (E[m] = ((u.readUshort(F, P + (N >> 3)) >>> (N & 7) & 127) << M) + k, E[m] > 2047 && (E[m] = 2047), N += 7);
							for (m = 0; m < 16; m++, _ += 2) {
								var S = E[m] << 1;
								t.decode._putsF(a, (v * s + _) * l, S << 16 - l);
							}
							_ -= _ & 1 ? 1 : 31;
						}
					}
				}
			}, t.decode._decodeNikon = function(e, n, r, i, a, o, s) {
				var c = [
					[
						0,
						0,
						1,
						5,
						1,
						1,
						1,
						1,
						1,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						0,
						5,
						4,
						3,
						6,
						2,
						7,
						1,
						0,
						8,
						9,
						11,
						10,
						12
					],
					[
						0,
						0,
						1,
						5,
						1,
						1,
						1,
						1,
						1,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						0,
						57,
						90,
						56,
						39,
						22,
						5,
						4,
						3,
						2,
						1,
						0,
						11,
						12,
						12
					],
					[
						0,
						0,
						1,
						4,
						2,
						3,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						5,
						4,
						6,
						3,
						7,
						2,
						8,
						1,
						9,
						0,
						10,
						11,
						12
					],
					[
						0,
						0,
						1,
						4,
						3,
						1,
						1,
						1,
						1,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						0,
						5,
						6,
						4,
						7,
						8,
						3,
						9,
						2,
						1,
						0,
						10,
						11,
						12,
						13,
						14
					],
					[
						0,
						0,
						1,
						5,
						1,
						1,
						1,
						1,
						1,
						1,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						8,
						92,
						75,
						58,
						41,
						7,
						6,
						5,
						4,
						3,
						2,
						1,
						0,
						13,
						14
					],
					[
						0,
						0,
						1,
						4,
						2,
						2,
						3,
						1,
						2,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						7,
						6,
						8,
						5,
						9,
						4,
						10,
						3,
						11,
						12,
						2,
						0,
						1,
						13,
						14
					]
				], l = e.t256[0], u = e.t257[0], d = e.t258[0], f = 0, p = 0, m = t.decode._make_decoder, h = t.decode._getbithuff, g = n[0].exifIFD.makerNote, _ = g.t150 ? g.t150 : g.t140, v = 0, y = _[v++], b = _[v++];
				(y == 73 || b == 88) && (v += 2110), y == 70 && (f = 2), d == 14 && (f += 3);
				for (var x = [[0, 0], [0, 0]], S = e.isLE ? t._binLE : t._binBE, C = 0; C < 2; C++) for (var w = 0; w < 2; w++) x[C][w] = S.readShort(_, v), v += 2;
				var T = 1 << d & 32767, E = 0, D = S.readShort(_, v);
				v += 2, D > 1 && (E = Math.floor(T / (D - 1))), y == 68 && b == 32 && E > 0 && (p = S.readShort(_, 562));
				var C, O, k, A, j, M, N = [0, 0], P = m(c[f]), F = [
					i,
					0,
					0,
					0
				];
				for (O = 0; O < u; O++) for (p && O == p && (P = m(c[f + 1])), k = 0; k < l; k++) {
					C = h(r, F, P[0], P), A = C & 15, j = C >>> 4, (M = (h(r, F, A - j, 0) << 1) + 1 << j >>> 1) & 1 << A - 1 || (M -= (1 << A) - (j == 0)), k < 2 ? N[k] = x[O & 1][k] += M : N[k & 1] += M;
					var I = Math.min(Math.max(N[k & 1], 0), (1 << d) - 1), L = (O * l + k) * d;
					t.decode._putsF(o, L, I << 16 - d);
				}
			}, t.decode._putsF = function(e, t, n) {
				n <<= 8 - (t & 7);
				var r = t >>> 3;
				e[r] |= n >>> 16, e[r + 1] |= n >>> 8, e[r + 2] |= n;
			}, t.decode._getbithuff = function(e, n, r, i) {
				t.decode._get_byte;
				var a, o = n[0], s = n[1], c = n[2], l = n[3];
				if (r == 0 || c < 0) return 0;
				for (; !l && c < r && (a = e[o++]) != -1 && !(l = 0);) s = (s << 8) + a, c += 8;
				if (a = s << 32 - c >>> 32 - r, i ? (c -= i[a + 1] >>> 8, a = i[a + 1] & 255) : c -= r, c < 0) throw "e";
				return n[0] = o, n[1] = s, n[2] = c, n[3] = l, a;
			}, t.decode._make_decoder = function(e) {
				var t, n, r, i, a, o = [];
				for (t = 16; t != 0 && !e[t]; t--);
				var s = 17;
				for (o[0] = t, r = n = 1; n <= t; n++) for (i = 0; i < e[n]; i++, ++s) for (a = 0; a < 1 << t - n; a++) r <= 1 << t && (o[r++] = n << 8 | e[s]);
				return o;
			}, t.decode._decodeNewJPEG = function(e, n, r, i, a, o) {
				i = Math.min(i, n.length - r);
				var s = e.t347, c = s ? s.length : 0, l = new Uint8Array(c + i);
				if (s) {
					for (var u = 216, d = 217, f = 0, p = 0; p < c - 1 && (s[p] != 255 || s[p + 1] != d); p++) l[f++] = s[p];
					var m = n[r], h = n[r + 1];
					(m != 255 || h != u) && (l[f++] = m, l[f++] = h);
					for (var p = 2; p < i; p++) l[f++] = n[r + p];
				} else for (var p = 0; p < i; p++) l[p] = n[r + p];
				if (e.t262[0] == 32803 || e.t259[0] == 7 && e.t262[0] == 34892) {
					var g = e.t258[0], _ = t.LosslessJpegDecode(l), v = _.length;
					if (g == 16) {
						if (e.isLE) for (var p = 0; p < v; p++) a[o + (p << 1)] = _[p] & 255, a[o + (p << 1) + 1] = _[p] >>> 8;
						else for (var p = 0; p < v; p++) a[o + (p << 1)] = _[p] >>> 8, a[o + (p << 1) + 1] = _[p] & 255;
					} else if (g == 14 || g == 12 || g == 10) for (var y = 16 - g, p = 0; p < v; p++) t.decode._putsF(a, p * g, _[p] << y);
					else if (g == 8) for (var p = 0; p < v; p++) a[o + p] = _[p];
					else throw Error("unsupported bit depth " + g);
				} else {
					var b = new t.JpegDecoder();
					b.parse(l);
					for (var x = b.getData({
						width: b.width,
						height: b.height,
						forceRGB: !0,
						isSourcePDF: !1
					}), p = 0; p < x.length; p++) a[o + p] = x[p];
				}
				e.t262[0] == 6 && (e.t262[0] = 2);
			}, t.decode._decodeOldJPEGInit = function(e, t, r, i) {
				var a = 0, o = 0, s, c, l = !1, u, d, f, p = e.t513, m = p ? p[0] : 0, h = e.t514, g = h ? h[0] : 0, _ = e.t324 || e.t273 || p, v = e.t530, y = 0, b = 0, x = e.t277 ? e.t277[0] : 1, S = e.t515;
				if (_ && (o = _[0], l = _.length > 1), !l) {
					if (t[r] == 255 && t[r + 1] == 216) return { jpegOffset: r };
					if (p != null && (t[r + m] == 255 && t[r + m + 1] == 216 ? a = r + m : n("JPEGInterchangeFormat does not point to SOI"), h == null ? n("JPEGInterchangeFormatLength field is missing") : (m >= o || m + g <= o) && n("JPEGInterchangeFormatLength field value is invalid"), a != null)) return { jpegOffset: a };
				}
				if (v != null && (y = v[0], b = v[1]), p != null && h != null) {
					if (g >= 2 && m + g <= o) {
						for (s = t[r + m + g - 2] == 255 && t[r + m + g - 1] == 216 ? new Uint8Array(g - 2) : new Uint8Array(g), u = 0; u < s.length; u++) s[u] = t[r + m + u];
						n("Incorrect JPEG interchange format: using JPEGInterchangeFormat offset to derive tables");
					} else n("JPEGInterchangeFormat+JPEGInterchangeFormatLength > offset to first strip or tile");
				}
				if (s == null) {
					var C = 0, w = [];
					w[C++] = 255, w[C++] = 216;
					var T = e.t519;
					if (T == null) throw Error("JPEGQTables tag is missing");
					for (u = 0; u < T.length; u++) for (w[C++] = 255, w[C++] = 219, w[C++] = 0, w[C++] = 67, w[C++] = u, d = 0; d < 64; d++) w[C++] = t[r + T[u] + d];
					for (f = 0; f < 2; f++) {
						var E = e[f == 0 ? "t520" : "t521"];
						if (E == null) throw Error((f == 0 ? "JPEGDCTables" : "JPEGACTables") + " tag is missing");
						for (u = 0; u < E.length; u++) {
							w[C++] = 255, w[C++] = 196;
							var D = 19;
							for (d = 0; d < 16; d++) D += t[r + E[u] + d];
							for (w[C++] = D >>> 8, w[C++] = D & 255, w[C++] = u | f << 4, d = 0; d < 16; d++) w[C++] = t[r + E[u] + d];
							for (d = 0; d < D; d++) w[C++] = t[r + E[u] + 16 + d];
						}
					}
					if (w[C++] = 255, w[C++] = 192, w[C++] = 0, w[C++] = 8 + 3 * x, w[C++] = 8, w[C++] = e.height >>> 8 & 255, w[C++] = e.height & 255, w[C++] = e.width >>> 8 & 255, w[C++] = e.width & 255, w[C++] = x, x == 1) w[C++] = 1, w[C++] = 17, w[C++] = 0;
					else for (u = 0; u < 3; u++) w[C++] = u + 1, w[C++] = u == 0 ? (y & 15) << 4 | b & 15 : 17, w[C++] = u;
					S != null && S[0] != 0 && (w[C++] = 255, w[C++] = 221, w[C++] = 0, w[C++] = 4, w[C++] = S[0] >>> 8 & 255, w[C++] = S[0] & 255), s = new Uint8Array(w);
				}
				var O = -1;
				for (u = 0; u < s.length - 1;) {
					if (s[u] == 255 && s[u + 1] == 192) {
						O = u;
						break;
					}
					u++;
				}
				if (O == -1) {
					var k = new Uint8Array(s.length + 10 + 3 * x);
					k.set(s);
					var A = s.length;
					if (O = s.length, s = k, s[A++] = 255, s[A++] = 192, s[A++] = 0, s[A++] = 8 + 3 * x, s[A++] = 8, s[A++] = e.height >>> 8 & 255, s[A++] = e.height & 255, s[A++] = e.width >>> 8 & 255, s[A++] = e.width & 255, s[A++] = x, x == 1) s[A++] = 1, s[A++] = 17, s[A++] = 0;
					else for (u = 0; u < 3; u++) s[A++] = u + 1, s[A++] = u == 0 ? (y & 15) << 4 | b & 15 : 17, s[A++] = u;
				}
				if (t[o] == 255 && t[o + 1] == 218) {
					var j = t[o + 2] << 8 | t[o + 3];
					for (c = new Uint8Array(j + 2), c[0] = t[o], c[1] = t[o + 1], c[2] = t[o + 2], c[3] = t[o + 3], u = 0; u < j - 2; u++) c[u + 4] = t[o + u + 4];
				} else {
					c = new Uint8Array(8 + 2 * x);
					var M = 0;
					if (c[M++] = 255, c[M++] = 218, c[M++] = 0, c[M++] = 6 + 2 * x, c[M++] = x, x == 1) c[M++] = 1, c[M++] = 0;
					else for (u = 0; u < 3; u++) c[M++] = u + 1, c[M++] = u << 4 | u;
					c[M++] = 0, c[M++] = 63, c[M++] = 0;
				}
				return {
					jpegOffset: r,
					tables: s,
					sosMarker: c,
					sofPosition: O
				};
			}, t.decode._decodeOldJPEG = function(e, n, r, i, a, o) {
				var s, c, l, u, d, f = t.decode._decodeOldJPEGInit(e, n, r, i);
				if (f.jpegOffset != null) for (c = r + i - f.jpegOffset, u = new Uint8Array(c), s = 0; s < c; s++) u[s] = n[f.jpegOffset + s];
				else {
					for (l = f.tables.length, (u = new Uint8Array(l + f.sosMarker.length + i + 2)).set(f.tables), d = l, u[f.sofPosition + 5] = e.height >>> 8 & 255, u[f.sofPosition + 6] = e.height & 255, u[f.sofPosition + 7] = e.width >>> 8 & 255, u[f.sofPosition + 8] = e.width & 255, (n[r] != 255 || n[r + 1] != SOS) && (u.set(f.sosMarker, d), d += sosMarker.length), s = 0; s < i; s++) u[d++] = n[r + s];
					u[d++] = 255, u[d++] = EOI;
				}
				var p = new t.JpegDecoder();
				p.parse(u);
				for (var m = p.getData({
					width: p.width,
					height: p.height,
					forceRGB: !0,
					isSourcePDF: !1
				}), s = 0; s < m.length; s++) a[o + s] = m[s];
				e.t262 && e.t262[0] == 6 && (e.t262[0] = 2);
			}, t.decode._decodePackBits = function(e, t, n, r, i) {
				for (var a = new Int8Array(e.buffer), o = new Int8Array(r.buffer), s = t + n; t < s;) {
					var c = a[t];
					if (t++, c >= 0 && c < 128) for (var l = 0; l < c + 1; l++) o[i] = a[t], i++, t++;
					if (c >= -127 && c < 0) {
						for (var l = 0; l < -c + 1; l++) o[i] = a[t], i++;
						t++;
					}
				}
				return i;
			}, t.decode._decodeThunder = function(e, t, n, r, i) {
				for (var a = [
					0,
					1,
					0,
					-1
				], o = [
					0,
					1,
					2,
					3,
					0,
					-3,
					-2,
					-1
				], s = t + n, c = i * 2, l = 0; t < s;) {
					var u = e[t], d = u >>> 6, f = u & 63;
					if (t++, d == 3 && (l = f & 15, r[c >>> 1] |= l << 4 * (1 - c & 1), c++), d == 0) for (var p = 0; p < f; p++) r[c >>> 1] |= l << 4 * (1 - c & 1), c++;
					if (d == 2) for (var p = 0; p < 2; p++) {
						var m = f >>> 3 * (1 - p) & 7;
						m != 4 && (l += o[m], r[c >>> 1] |= l << 4 * (1 - c & 1), c++);
					}
					if (d == 1) for (var p = 0; p < 3; p++) {
						var m = f >>> 2 * (2 - p) & 3;
						m != 2 && (l += a[m], r[c >>> 1] |= l << 4 * (1 - c & 1), c++);
					}
				}
			}, t.decode._dmap = {
				1: 0,
				"011": 1,
				"000011": 2,
				"0000011": 3,
				"010": -1,
				"000010": -2,
				"0000010": -3
			}, t.decode._lens = (function() {
				var e = function(e, t, n, r) {
					for (var i = 0; i < t.length; i++) e[t[i]] = n + i * r;
				}, t = "00110101,000111,0111,1000,1011,1100,1110,1111,10011,10100,00111,01000,001000,000011,110100,110101,101010,101011,0100111,0001100,0001000,0010111,0000011,0000100,0101000,0101011,0010011,0100100,0011000,00000010,00000011,00011010,00011011,00010010,00010011,00010100,00010101,00010110,00010111,00101000,00101001,00101010,00101011,00101100,00101101,00000100,00000101,00001010,00001011,01010010,01010011,01010100,01010101,00100100,00100101,01011000,01011001,01011010,01011011,01001010,01001011,00110010,00110011,00110100", n = "0000110111,010,11,10,011,0011,0010,00011,000101,000100,0000100,0000101,0000111,00000100,00000111,000011000,0000010111,0000011000,0000001000,00001100111,00001101000,00001101100,00000110111,00000101000,00000010111,00000011000,000011001010,000011001011,000011001100,000011001101,000001101000,000001101001,000001101010,000001101011,000011010010,000011010011,000011010100,000011010101,000011010110,000011010111,000001101100,000001101101,000011011010,000011011011,000001010100,000001010101,000001010110,000001010111,000001100100,000001100101,000001010010,000001010011,000000100100,000000110111,000000111000,000000100111,000000101000,000001011000,000001011001,000000101011,000000101100,000001011010,000001100110,000001100111", r = "11011,10010,010111,0110111,00110110,00110111,01100100,01100101,01101000,01100111,011001100,011001101,011010010,011010011,011010100,011010101,011010110,011010111,011011000,011011001,011011010,011011011,010011000,010011001,010011010,011000,010011011", i = "0000001111,000011001000,000011001001,000001011011,000000110011,000000110100,000000110101,0000001101100,0000001101101,0000001001010,0000001001011,0000001001100,0000001001101,0000001110010,0000001110011,0000001110100,0000001110101,0000001110110,0000001110111,0000001010010,0000001010011,0000001010100,0000001010101,0000001011010,0000001011011,0000001100100,0000001100101", a = "00000001000,00000001100,00000001101,000000010010,000000010011,000000010100,000000010101,000000010110,000000010111,000000011100,000000011101,000000011110,000000011111";
				t = t.split(","), n = n.split(","), r = r.split(","), i = i.split(","), a = a.split(",");
				var o = {}, s = {};
				return e(o, t, 0, 1), e(o, r, 64, 64), e(o, a, 1792, 64), e(s, n, 0, 1), e(s, i, 64, 64), e(s, a, 1792, 64), [o, s];
			})(), t.decode._decodeG4 = function(e, n, r, i, a, o, s) {
				for (var c = t.decode, l = n << 3, u = 0, d = "", f = [], p = [], m = 0; m < o; m++) p.push(0);
				p = c._makeDiff(p);
				for (var h = 0, g = 0, _ = 0, v = 0, y = 0, b = 0, x = "", S = 0, C = Math.ceil(o / 8) * 8; l >>> 3 < n + r;) {
					_ = c._findDiff(p, h + (h == 0 ? 0 : 1), 1 - y), v = c._findDiff(p, _, y);
					var w = 0;
					if (s == 1 && (w = e[l >>> 3] >>> 7 - (l & 7) & 1), s == 2 && (w = e[l >>> 3] >>> (l & 7) & 1), l++, d += w, x == "H") {
						if (c._lens[y][d] != null) {
							var T = c._lens[y][d];
							d = "", u += T, T < 64 && (c._addNtimes(f, u, y), h += u, y = 1 - y, u = 0, --S == 0 && (x = ""));
						}
					} else d == "0001" && (d = "", c._addNtimes(f, v - h, y), h = v), d == "001" && (d = "", x = "H", S = 2), c._dmap[d] != null && (g = _ + c._dmap[d], c._addNtimes(f, g - h, y), h = g, d = "", y = 1 - y);
					f.length == o && x == "" && (c._writeBits(f, i, a * 8 + b * C), y = 0, b++, h = 0, p = c._makeDiff(f), f = []);
				}
			}, t.decode._findDiff = function(e, t, n) {
				for (var r = 0; r < e.length; r += 2) if (e[r] >= t && e[r + 1] == n) return e[r];
			}, t.decode._makeDiff = function(e) {
				var t = [];
				e[0] == 1 && t.push(0, 1);
				for (var n = 1; n < e.length; n++) e[n - 1] != e[n] && t.push(n, e[n]);
				return t.push(e.length, 0, e.length, 1), t;
			}, t.decode._decodeG2 = function(e, n, r, i, a, o, s) {
				for (var c = t.decode, l = n << 3, u = 0, d = "", f = [], p = 0, m = 0, h = Math.ceil(o / 8) * 8; l >>> 3 < n + r;) {
					var g = 0;
					s == 1 && (g = e[l >>> 3] >>> 7 - (l & 7) & 1), s == 2 && (g = e[l >>> 3] >>> (l & 7) & 1), l++, d += g, (u = c._lens[p][d]) != null && (c._addNtimes(f, u, p), d = "", u < 64 && (p = 1 - p), f.length == o && (c._writeBits(f, i, a * 8 + m * h), f = [], m++, p = 0, l & 7 && (l += 8 - (l & 7)), u >= 64 && (l += 8)));
				}
			}, t.decode._decodeG3 = function(e, n, r, i, a, o, s, c) {
				for (var l = t.decode, u = n << 3, d = 0, f = "", p = [], m = [], h = 0; h < o; h++) p.push(0);
				for (var g = 0, _ = 0, v = 0, y = 0, b = 0, x = -1, S = "", C = 0, w = !0, T = Math.ceil(o / 8) * 8; u >>> 3 < n + r;) {
					v = l._findDiff(m, g + (g == 0 ? 0 : 1), 1 - b), y = l._findDiff(m, v, b);
					var E = 0;
					if (s == 1 && (E = e[u >>> 3] >>> 7 - (u & 7) & 1), s == 2 && (E = e[u >>> 3] >>> (u & 7) & 1), u++, f += E, w) {
						if (l._lens[b][f] != null) {
							var D = l._lens[b][f];
							f = "", d += D, D < 64 && (l._addNtimes(p, d, b), b = 1 - b, d = 0);
						}
					} else if (S == "H") {
						if (l._lens[b][f] != null) {
							var D = l._lens[b][f];
							f = "", d += D, D < 64 && (l._addNtimes(p, d, b), g += d, b = 1 - b, d = 0, --C == 0 && (S = ""));
						}
					} else f == "0001" && (f = "", l._addNtimes(p, y - g, b), g = y), f == "001" && (f = "", S = "H", C = 2), l._dmap[f] != null && (_ = v + l._dmap[f], l._addNtimes(p, _ - g, b), g = _, f = "", b = 1 - b);
					f.endsWith("000000000001") && (x >= 0 && l._writeBits(p, i, a * 8 + x * T), c && (s == 1 && (w = (e[u >>> 3] >>> 7 - (u & 7) & 1) == 1), s == 2 && (w = (e[u >>> 3] >>> (u & 7) & 1) == 1), u++), f = "", b = 0, x++, g = 0, m = l._makeDiff(p), p = []);
				}
				p.length == o && l._writeBits(p, i, a * 8 + x * T);
			}, t.decode._addNtimes = function(e, t, n) {
				for (var r = 0; r < t; r++) e.push(n);
			}, t.decode._writeBits = function(e, t, n) {
				for (var r = 0; r < e.length; r++) t[n + r >>> 3] |= e[r] << 7 - (n + r & 7);
			}, t.decode._decodeLZW = t.decode._decodeLZW = function() {
				var e, t, n, r, i = 0, a = 0, o = 0, s = 0, c = function() {
					var n = e >>> 3, r = (t[n] << 16 | t[n + 1] << 8 | t[n + 2]) >>> 24 - (e & 7) - a & (1 << a) - 1;
					return e += a, r;
				}, l = /* @__PURE__ */ new Uint32Array(16384), u = 0, d = function(e) {
					if (e != u) {
						u = e, o = 1 << e, s = o + 1;
						for (var t = 0; t < s + 1; t++) l[4 * t] = l[4 * t + 3] = t, l[4 * t + 1] = 65535, l[4 * t + 2] = 1;
					}
				}, f = function(e) {
					a = e + 1, i = s + 1;
				}, p = function(e) {
					for (var t = e << 2, i = l[t + 2], a = r + i - 1; t != 65535;) n[a--] = l[t], t = l[t + 1];
					r += i;
				}, m = function(e, t) {
					var n = i << 2, r = e << 2;
					l[n] = l[(t << 2) + 3], l[n + 1] = r, l[n + 2] = l[r + 2] + 1, l[n + 3] = l[r + 3], ++i + 1 == 1 << a && a != 12 && a++;
				};
				return function(a, l, u, h, g, _) {
					e = l << 3, t = a, n = h, r = g;
					var v = l + u << 3, y = 0, b = 0;
					for (d(_), f(_); e < v && (y = c()) != s;) {
						if (y == o) {
							if (f(_), (y = c()) == s) break;
							p(y);
						} else y < i ? (p(y), m(b, y)) : (m(b, b), p(i - 1));
						b = y;
					}
					return r;
				};
			}(), t.tags = {}, t._types = function() {
				var e = Array(250);
				return e.fill(0), e = e.concat([
					0,
					0,
					0,
					0,
					4,
					3,
					3,
					3,
					3,
					3,
					0,
					0,
					3,
					0,
					0,
					0,
					3,
					0,
					0,
					2,
					2,
					2,
					2,
					4,
					3,
					0,
					0,
					3,
					4,
					4,
					3,
					3,
					5,
					5,
					3,
					2,
					5,
					5,
					0,
					0,
					0,
					0,
					4,
					4,
					0,
					0,
					3,
					3,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					2,
					2,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					2,
					2,
					3,
					5,
					5,
					3,
					0,
					3,
					3,
					4,
					4,
					4,
					3,
					4,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					3,
					3,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					7,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					4,
					4,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					3,
					3,
					5,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					7,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0,
					0
				]), {
					basic: {
						main: e,
						rest: {
							33432: 2,
							33434: 5,
							33437: 5,
							34665: 4,
							34850: 3,
							34853: 4,
							34855: 3,
							34864: 3,
							34866: 4,
							36864: 7,
							36867: 2,
							36868: 2,
							37121: 7,
							37377: 10,
							37378: 5,
							37380: 10,
							37381: 5,
							37383: 3,
							37384: 3,
							37385: 3,
							37386: 5,
							37510: 7,
							37520: 2,
							37521: 2,
							37522: 2,
							40960: 7,
							40961: 3,
							40962: 4,
							40963: 4,
							40965: 4,
							41486: 5,
							41487: 5,
							41488: 3,
							41985: 3,
							41986: 3,
							41987: 3,
							41988: 5,
							41989: 3,
							41990: 3,
							41993: 3,
							41994: 3,
							41995: 7,
							41996: 3,
							42032: 2,
							42033: 2,
							42034: 5,
							42036: 2,
							42037: 2,
							59932: 7
						}
					},
					gps: {
						main: [
							1,
							2,
							5,
							2,
							5,
							1,
							5,
							5,
							0,
							9
						],
						rest: {
							18: 2,
							29: 2
						}
					}
				};
			}(), t._readIFD = function(e, r, i, a, o, s) {
				var c = e.readUshort(r, i);
				i += 2;
				var l = {};
				s.debug && n("   ".repeat(o), a.length - 1, ">>>----------------");
				for (var u = 0; u < c; u++) {
					var d = e.readUshort(r, i);
					i += 2;
					var f = e.readUshort(r, i);
					i += 2;
					var p = e.readUint(r, i);
					i += 4;
					var m = e.readUint(r, i);
					i += 4;
					var h = [];
					if (f == 1 || f == 7) {
						var g = p < 5 ? i - 4 : m;
						g + p > r.buffer.byteLength && (p = r.buffer.byteLength - g), h = new Uint8Array(r.buffer, g, p);
					}
					if (f == 2) {
						var _ = p < 5 ? i - 4 : m, v = r[_], y = Math.max(0, Math.min(p - 1, r.length - _));
						v < 128 || y == 0 ? h.push(e.readASCII(r, _, y)) : h = new Uint8Array(r.buffer, _, y);
					}
					if (f == 3) for (var b = 0; b < p; b++) h.push(e.readUshort(r, (p < 3 ? i - 4 : m) + 2 * b));
					if (f == 4 || f == 13) for (var b = 0; b < p; b++) h.push(e.readUint(r, (p < 2 ? i - 4 : m) + 4 * b));
					if (f == 5 || f == 10) for (var x = f == 5 ? e.readUint : e.readInt, b = 0; b < p; b++) h.push([x(r, m + b * 8), x(r, m + b * 8 + 4)]);
					if (f == 8) for (var b = 0; b < p; b++) h.push(e.readShort(r, (p < 3 ? i - 4 : m) + 2 * b));
					if (f == 9) for (var b = 0; b < p; b++) h.push(e.readInt(r, (p < 2 ? i - 4 : m) + 4 * b));
					if (f == 11) for (var b = 0; b < p; b++) h.push(e.readFloat(r, m + b * 4));
					if (f == 12) for (var b = 0; b < p; b++) h.push(e.readDouble(r, m + b * 8));
					if (p != 0 && h.length == 0) {
						if (n(d, "unknown TIFF tag type: ", f, "num:", p), u == 0) return;
					} else {
						if (s.debug && n("   ".repeat(o), d, f, t.tags[d], h), l["t" + d] = h, !(d == 330 && l.t272 && l.t272[0] == "DSLR-A100") && (d == 330 || d == 34665 || d == 34853 || d == 50740 && e.readUshort(r, e.readUint(h, 0)) < 300 || d == 61440)) {
							for (var S = d == 50740 ? [e.readUint(h, 0)] : h, C = [], b = 0; b < S.length; b++) t._readIFD(e, r, S[b], C, o + 1, s);
							d == 330 && (l.subIFD = C), d == 34665 && (l.exifIFD = C[0]), d == 34853 && (l.gpsiIFD = C[0]), d == 50740 && (l.dngPrvt = C[0]), d == 61440 && (l.fujiIFD = C[0]);
						}
						if (d == 37500 && s.parseMN) {
							var w = h;
							if (e.readASCII(w, 0, 5) == "Nikon") l.makerNote = t.decode(w.slice(10).buffer)[0];
							else if (e.readASCII(w, 0, 5) == "OLYMP" || e.readASCII(w, 0, 9) == "OM SYSTEM") {
								var T = [
									8208,
									8224,
									8240,
									8256,
									8272
								], E = [];
								t._readIFD(e, w, w[1] == 77 ? 16 : w[5] == 85 ? 12 : 8, E, o + 1, s);
								for (var D = l.makerNote = E.pop(), b = 0; b < T.length; b++) {
									var O = "t" + T[b];
									D[O] != null && (t._readIFD(e, w, D[O][0], E, o + 1, s), D[O] = E.pop());
								}
								D.t12288 &&= (t._readIFD(e, D.t12288, 0, E, o + 1, s), E.pop());
							} else if (e.readUshort(r, m) < 300 && e.readUshort(r, m + 4) <= 12) {
								var E = [];
								t._readIFD(e, r, m, E, o + 1, s), l.makerNote = E[0];
							}
						}
					}
				}
				return a.push(l), s.debug && n("   ".repeat(o), "<<<---------------"), i;
			}, t._writeIFD = function(e, n, r, i, a) {
				var o = Object.keys(a), s = o.length;
				a.exifIFD && s--, a.gpsiIFD && s--, e.writeUshort(r, i, s), i += 2;
				for (var c = i + s * 12 + 4, l = 0; l < o.length; l++) {
					var u = o[l];
					if (u != "t34665" && u != "t34853") {
						u == "exifIFD" && (u = "t34665"), u == "gpsiIFD" && (u = "t34853");
						var d = parseInt(u.slice(1)), f = n.main[d];
						if ((f ??= n.rest[d]) == null || f == 0) throw Error("unknown type of tag: " + d);
						var p = a[u];
						if (d == 34665) {
							var m = t._writeIFD(e, n, r, c, a.exifIFD);
							p = [c], c = m[1];
						}
						if (d == 34853) {
							var m = t._writeIFD(e, t._types.gps, r, c, a.gpsiIFD);
							p = [c], c = m[1];
						}
						f == 2 && (p = p[0] + "\0");
						var h = p.length;
						e.writeUshort(r, i, d), i += 2, e.writeUshort(r, i, f), i += 2, e.writeUint(r, i, h), i += 4;
						var g = [
							-1,
							1,
							1,
							2,
							4,
							8,
							0,
							1,
							0,
							4,
							8,
							0,
							8
						][f] * h, _ = i;
						if (g > 4 && (e.writeUint(r, i, c), _ = c), f == 1 || f == 7) for (var v = 0; v < h; v++) r[_ + v] = p[v];
						else if (f == 2) e.writeASCII(r, _, p);
						else if (f == 3) for (var v = 0; v < h; v++) e.writeUshort(r, _ + 2 * v, p[v]);
						else if (f == 4) for (var v = 0; v < h; v++) e.writeUint(r, _ + 4 * v, p[v]);
						else if (f == 5 || f == 10) for (var y = f == 5 ? e.writeUint : e.writeInt, v = 0; v < h; v++) {
							var b = p[v], x = b[0], S = b[1];
							if (x == null) throw "e";
							y(r, _ + 8 * v, x), y(r, _ + 8 * v + 4, S);
						}
						else if (f == 9) for (var v = 0; v < h; v++) e.writeInt(r, _ + 4 * v, p[v]);
						else if (f == 12) for (var v = 0; v < h; v++) e.writeDouble(r, _ + 8 * v, p[v]);
						else throw f;
						g > 4 && (g += g & 1, c += g), i += 4;
					}
				}
				return [i, c];
			}, t.toRGBA8 = function(e, t) {
				function r(e) {
					return e < .0031308 ? 12.92 * e : 1.055 * e ** (1 / 2.4) - .055;
				}
				var i = e.width, a = e.height, o = i * a;
				o * 4;
				var s = e.data, c = new Uint8Array(o * 4), l = e.t262 ? e.t262[0] : 2, u = e.t258 ? Math.min(32, e.t258[0]) : 1;
				e.t262 == null && u == 1 && (l = 0);
				var d = e.t277 ? e.t277[0] : e.t258 ? e.t258.length : [
					1,
					1,
					3,
					1,
					1,
					4,
					3
				][l], f = e.t339 ? e.t339[0] : null;
				if (l == 1 && u == 32 && f != 3) throw "e";
				var p = Math.ceil(d * u * i / 8);
				if (l == 0) {
					t = 1 / 256;
					for (var m = 0; m < a; m++) {
						var h = m * p, g = m * i;
						if (u == 1) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + (_ >> 3)] >> 7 - (_ & 7) & 1;
							c[v] = c[v + 1] = c[v + 2] = (1 - y) * 255, c[v + 3] = 255;
						}
						if (u == 4) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + (_ >> 1)] >> 4 - 4 * (_ & 1) & 15;
							c[v] = c[v + 1] = c[v + 2] = (15 - y) * 17, c[v + 3] = 255;
						}
						if (u == 8) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + _];
							c[v] = c[v + 1] = c[v + 2] = 255 - y, c[v + 3] = 255;
						}
						if (u == 16) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, b = h + 2 * _, y = s[b + 1] << 8 | s[b];
							c[v] = c[v + 1] = c[v + 2] = Math.min(255, 255 - ~~(y * t)), c[v + 3] = 255;
						}
					}
				} else if (l == 1) {
					t ??= 1 / 256;
					for (var x = s.length & 3 ? null : new Float32Array(s.buffer), m = 0; m < a; m++) {
						var h = m * p, g = m * i;
						if (u == 1) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + (_ >> 3)] >> 7 - (_ & 7) & 1;
							c[v] = c[v + 1] = c[v + 2] = y * 255, c[v + 3] = 255;
						}
						if (u == 2) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + (_ >> 2)] >> 6 - 2 * (_ & 3) & 3;
							c[v] = c[v + 1] = c[v + 2] = y * 85, c[v + 3] = 255;
						}
						if (u == 8) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, y = s[h + _ * d];
							c[v] = c[v + 1] = c[v + 2] = y, c[v + 3] = 255;
						}
						if (u == 16) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, b = h + 2 * _, y = s[b + 1] << 8 | s[b];
							c[v] = c[v + 1] = c[v + 2] = Math.min(255, ~~(y * t)), c[v + 3] = 255;
						}
						if (u == 32) for (var _ = 0; _ < i; _++) {
							var v = g + _ << 2, b = (h >>> 2) + _, y = x[b];
							c[v] = c[v + 1] = c[v + 2] = ~~(.5 + 255 * y), c[v + 3] = 255;
						}
					}
				} else if (l == 2) {
					if (u == 8) {
						if (d == 1) for (var _ = 0; _ < o; _++) c[4 * _] = c[4 * _ + 1] = c[4 * _ + 2] = s[_], c[4 * _ + 3] = 255;
						if (d == 3) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * 3;
							c[v] = s[S], c[v + 1] = s[S + 1], c[v + 2] = s[S + 2], c[v + 3] = 255;
						}
						if (d >= 4) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * d;
							c[v] = s[S], c[v + 1] = s[S + 1], c[v + 2] = s[S + 2], c[v + 3] = s[S + 3];
						}
					} else if (u == 16) {
						if (d == 4) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * 8 + 1;
							c[v] = s[S], c[v + 1] = s[S + 2], c[v + 2] = s[S + 4], c[v + 3] = s[S + 6];
						}
						if (d == 3) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * 6 + 1;
							c[v] = s[S], c[v + 1] = s[S + 2], c[v + 2] = s[S + 4], c[v + 3] = 255;
						}
					} else if (u == 32) {
						for (var C = new Float32Array(s.buffer), w = 0, _ = 0; _ < C.length; _++) w = Math.min(w, C[_]);
						if (w < 0) for (var _ = 0; _ < s.length; _ += 4) {
							var T = s[_];
							s[_] = s[_ + 3], s[_ + 3] = T, T = s[_ + 1], s[_ + 1] = s[_ + 2], s[_ + 2] = T;
						}
						for (var E = [], _ = 0; _ < 65536; _++) E.push(r(_ / 65535));
						for (var _ = 0; _ < C.length; _++) {
							var D = Math.max(0, Math.min(1, C[_]));
							C[_] = E[~~(.5 + D * 65535)];
						}
						if (d == 3) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * 3;
							c[v] = ~~(.5 + C[S] * 255), c[v + 1] = ~~(.5 + C[S + 1] * 255), c[v + 2] = ~~(.5 + C[S + 2] * 255), c[v + 3] = 255;
						}
						else if (d == 4) for (var _ = 0; _ < o; _++) {
							var v = _ << 2, S = _ * 4;
							c[v] = ~~(.5 + C[S] * 255), c[v + 1] = ~~(.5 + C[S + 1] * 255), c[v + 2] = ~~(.5 + C[S + 2] * 255), c[v + 3] = ~~(.5 + C[S + 3] * 255);
						}
						else throw d;
					} else throw u;
				} else if (l == 3) for (var O = e.t320, k = 1 << u, A = u == 8 && d > 1 && e.t338 && e.t338[0] != 0, m = 0; m < a; m++) for (var j = 0; j < i; j++) {
					var _ = m * i + j, v = _ << 2, M = 0, N = m * p;
					if (u == 1) M = s[N + (j >>> 3)] >>> 7 - (j & 7) & 1;
					else if (u == 2) M = s[N + (j >>> 2)] >>> 6 - 2 * (j & 3) & 3;
					else if (u == 4) M = s[N + (j >>> 1)] >>> 4 - 4 * (j & 1) & 15;
					else if (u == 8) M = s[N + j * d];
					else throw u;
					c[v] = O[M] >> 8, c[v + 1] = O[k + M] >> 8, c[v + 2] = O[k + k + M] >> 8, c[v + 3] = A ? s[N + j * d + 1] : 255;
				}
				else if (l == 5) for (var P = +(d > 4), _ = 0; _ < o; _++) {
					var v = _ << 2, F = _ * d;
					if (window.UDOC) {
						var I = s[F], L = s[F + 1], R = s[F + 2], z = s[F + 3], B = UDOC.C.cmykToRgb([
							1 / 255 * I,
							1 / 255 * L,
							1 / 255 * R,
							1 / 255 * z
						]);
						c[v] = ~~(.5 + 255 * B[0]), c[v + 1] = ~~(.5 + 255 * B[1]), c[v + 2] = ~~(.5 + 255 * B[2]);
					} else {
						var I = 255 - s[F], L = 255 - s[F + 1], R = 255 - s[F + 2], z = (255 - s[F + 3]) * (1 / 255);
						c[v] = ~~(I * z + .5), c[v + 1] = ~~(L * z + .5), c[v + 2] = ~~(R * z + .5);
					}
					c[v + 3] = 255 * (1 - P) + s[F + 4] * P;
				}
				else if (l == 6 && e.t278) for (var V = e.t278[0], m = 0; m < a; m += V) for (var _ = m * i, H = V * i, U = 0; U < H; U++) {
					var v = 4 * (_ + U), F = 3 * _ + 4 * (U >>> 1), R = s[F + (U & 1)], W = s[F + 2] - 128, G = s[F + 3] - 128, K = R + ((G >> 2) + (G >> 3) + (G >> 5)), q = R - ((W >> 2) + (W >> 4) + (W >> 5)) - ((G >> 1) + (G >> 3) + (G >> 4) + (G >> 5)), ee = R + (W + (W >> 1) + (W >> 2) + (W >> 6));
					c[v] = Math.max(0, Math.min(255, K)), c[v + 1] = Math.max(0, Math.min(255, q)), c[v + 2] = Math.max(0, Math.min(255, ee)), c[v + 3] = 255;
				}
				else if (l == 32845) for (var m = 0; m < a; m++) for (var j = 0; j < i; j++) {
					var F = (m * i + j) * 6, v = (m * i + j) * 4, te = s[F + 1] << 8 | s[F], te = 2 ** ((te + .5) / 256 - 64), J = (s[F + 3] + .5) / 410, Y = (s[F + 5] + .5) / 410, X = 9 * J / (6 * J - 16 * Y + 12), ne = 4 * Y / (6 * J - 16 * Y + 12), Z = te, re = X * Z / ne, R = Z, ie = (1 - X - ne) * Z / ne, K = 2.69 * re - 1.276 * R - .414 * ie, q = -1.022 * re + 1.978 * R + .044 * ie, ee = .061 * re - .224 * R + 1.163 * ie;
					c[v] = r(Math.min(K, 1)) * 255, c[v + 1] = r(Math.min(q, 1)) * 255, c[v + 2] = r(Math.min(ee, 1)) * 255, c[v + 3] = 255;
				}
				else n("Unknown Photometric interpretation: " + l);
				return c;
			}, t.replaceIMG = function(e) {
				e ??= document.getElementsByTagName("img");
				for (var n = [
					"tif",
					"tiff",
					"dng",
					"cr2",
					"nef"
				], r = 0; r < e.length; r++) {
					var i = e[r], a = i.getAttribute("src");
					if (a != null) {
						var o = a.split(".").pop().toLowerCase();
						if (n.indexOf(o) != -1) {
							var s = new XMLHttpRequest();
							t._xhrs.push(s), t._imgs.push(i), s.open("GET", a), s.responseType = "arraybuffer", s.onload = t._imgLoaded, s.send();
						}
					}
				}
			}, t._xhrs = [], t._imgs = [], t._imgLoaded = function(e) {
				var n = t._xhrs.indexOf(e.target), r = t._imgs[n];
				t._xhrs.splice(n, 1), t._imgs.splice(n, 1), r.setAttribute("src", t.bufferToURI(e.target.response));
			}, t.bufferToURI = function(e) {
				var n = t.decode(e), r = n, i = 0, a = r[0];
				n[0].subIFD && (r = r.concat(n[0].subIFD));
				for (var o = 0; o < r.length; o++) {
					var s = r[o];
					if (!(s.t258 == null || s.t258.length < 3)) {
						var c = s.t256 * s.t257;
						c > i && (i = c, a = s);
					}
				}
				t.decodeImage(e, a, n);
				var l = t.toRGBA8(a), u = a.width, d = a.height, f = document.createElement("canvas");
				f.width = u, f.height = d;
				var p = f.getContext("2d"), m = new ImageData(new Uint8ClampedArray(l.buffer), u, d);
				return p.putImageData(m, 0, 0), f.toDataURL();
			}, t._binBE = {
				nextZero: function(e, t) {
					for (; e[t] != 0;) t++;
					return t;
				},
				readUshort: function(e, t) {
					return e[t] << 8 | e[t + 1];
				},
				readShort: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 1], r[1] = e[n + 0], t._binBE.i16[0];
				},
				readInt: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 3], r[1] = e[n + 2], r[2] = e[n + 1], r[3] = e[n + 0], t._binBE.i32[0];
				},
				readUint: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 3], r[1] = e[n + 2], r[2] = e[n + 1], r[3] = e[n + 0], t._binBE.ui32[0];
				},
				readASCII: function(e, t, n) {
					for (var r = "", i = 0; i < n; i++) r += String.fromCharCode(e[t + i]);
					return r;
				},
				readFloat: function(e, n) {
					for (var r = t._binBE.ui8, i = 0; i < 4; i++) r[i] = e[n + 3 - i];
					return t._binBE.fl32[0];
				},
				readDouble: function(e, n) {
					for (var r = t._binBE.ui8, i = 0; i < 8; i++) r[i] = e[n + 7 - i];
					return t._binBE.fl64[0];
				},
				writeUshort: function(e, t, n) {
					e[t] = n >> 8 & 255, e[t + 1] = n & 255;
				},
				writeInt: function(e, n, r) {
					var i = t._binBE.ui8;
					t._binBE.i32[0] = r, e[n + 3] = i[0], e[n + 2] = i[1], e[n + 1] = i[2], e[n + 0] = i[3];
				},
				writeUint: function(e, t, n) {
					e[t] = n >> 24 & 255, e[t + 1] = n >> 16 & 255, e[t + 2] = n >> 8 & 255, e[t + 3] = n & 255;
				},
				writeASCII: function(e, t, n) {
					for (var r = 0; r < n.length; r++) e[t + r] = n.charCodeAt(r);
				},
				writeDouble: function(e, n, r) {
					t._binBE.fl64[0] = r;
					for (var i = 0; i < 8; i++) e[n + i] = t._binBE.ui8[7 - i];
				}
			}, t._binBE.ui8 = /* @__PURE__ */ new Uint8Array(8), t._binBE.i16 = new Int16Array(t._binBE.ui8.buffer), t._binBE.i32 = new Int32Array(t._binBE.ui8.buffer), t._binBE.ui32 = new Uint32Array(t._binBE.ui8.buffer), t._binBE.fl32 = new Float32Array(t._binBE.ui8.buffer), t._binBE.fl64 = new Float64Array(t._binBE.ui8.buffer), t._binLE = {
				nextZero: t._binBE.nextZero,
				readUshort: function(e, t) {
					return e[t + 1] << 8 | e[t];
				},
				readShort: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 0], r[1] = e[n + 1], t._binBE.i16[0];
				},
				readInt: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 0], r[1] = e[n + 1], r[2] = e[n + 2], r[3] = e[n + 3], t._binBE.i32[0];
				},
				readUint: function(e, n) {
					var r = t._binBE.ui8;
					return r[0] = e[n + 0], r[1] = e[n + 1], r[2] = e[n + 2], r[3] = e[n + 3], t._binBE.ui32[0];
				},
				readASCII: t._binBE.readASCII,
				readFloat: function(e, n) {
					for (var r = t._binBE.ui8, i = 0; i < 4; i++) r[i] = e[n + i];
					return t._binBE.fl32[0];
				},
				readDouble: function(e, n) {
					for (var r = t._binBE.ui8, i = 0; i < 8; i++) r[i] = e[n + i];
					return t._binBE.fl64[0];
				},
				writeUshort: function(e, t, n) {
					e[t] = n & 255, e[t + 1] = n >> 8 & 255;
				},
				writeInt: function(e, n, r) {
					var i = t._binBE.ui8;
					t._binBE.i32[0] = r, e[n + 0] = i[0], e[n + 1] = i[1], e[n + 2] = i[2], e[n + 3] = i[3];
				},
				writeUint: function(e, t, n) {
					e[t] = n >>> 0 & 255, e[t + 1] = n >>> 8 & 255, e[t + 2] = n >>> 16 & 255, e[t + 3] = n >>> 24 & 255;
				},
				writeASCII: t._binBE.writeASCII
			}, t._copyTile = function(e, t, n, r, i, a, o, s) {
				for (var c = Math.min(t, i - o), l = Math.min(n, a - s), u = 0; u < l; u++) for (var d = (s + u) * i + o, f = u * t, p = 0; p < c; p++) r[d + p] = e[f + p];
			}, t.LosslessJpegDecode = function() {
				var e, t;
				function n() {
					return e[t++];
				}
				function r() {
					return e[t++] << 8 | e[t++];
				}
				function i(e) {
					for (var t = n(), r = [
						0,
						0,
						0,
						255
					], i = [], o = 0; o < 16; o++) i[o] = n();
					for (var o = 0; o < 16; o++) for (var s = 0; s < i[o]; s++) {
						var c = a(r, 0, o + 1, 1);
						r[c + 3] = n();
					}
					var l = /* @__PURE__ */ new Uint8Array(256);
					e[t] = [new Uint8Array(r), l];
					for (var o = 0; o < 256; o++) {
						for (var u = 8, d = o, f = 0, p = 0; r[f + 3] == 255 && u != 0;) p = d >> --u & 1, f = r[f + p];
						l[o] = f;
					}
				}
				function a(e, t, n, r) {
					if (e[t + 3] != 255) return 0;
					if (n == 0) return t;
					for (var i = 0; i < 2; i++) {
						e[t + i] == 0 && (e[t + i] = e.length, e.push(0, 0, r, 255));
						var o = a(e, e[t + i], n - 1, r + 1);
						if (o != 0) return o;
					}
					return 0;
				}
				function o(e) {
					for (var t = e.b, n = e.f; t < 25 && e.a < e.d;) {
						var r = e.data[e.a++];
						r == 255 && !e.c && e.a++, n = n << 8 | r, t += 8;
					}
					if (t < 0) throw "e";
					e.b = t, e.f = n;
				}
				function s(e, t) {
					return t.b < e && o(t), t.f >> (t.b -= e) & 65535 >> 16 - e;
				}
				function c(e, t) {
					var n = e[0], r = 0, i = 255, a = 0;
					t.b < 16 && o(t);
					var s = t.f >> t.b - 8 & 255;
					for (r = e[1][s], i = n[r + 3], t.b -= n[r + 2]; i == 255;) a = t.f >> --t.b & 1, r = n[r + a], i = n[r + 3];
					return i;
				}
				function l(e, t) {
					return e < 32768 >> 16 - t && (e += -(1 << t) + 1), e;
				}
				function u(e, t) {
					var n = c(e, t);
					return n == 0 ? 0 : n == 16 ? -32768 : l(s(n, t), n);
				}
				function d(e, t, n, r, i, a) {
					for (var o = 0, s = 0; s < a; s++) {
						for (var c = s * t, l = 0; l < t; l += i) {
							o++;
							for (var d = 0; d < i; d++) e[c + l + d] = u(r[d], n);
						}
						if (n.e != 0 && o % n.e == 0 && s != 0) {
							for (var f = n.a, p = n.data; p[f] != 255 || !(208 <= p[f + 1] && p[f + 1] <= 215);) f--;
							n.a = f + 2, n.f = 0, n.b = 0;
						}
					}
				}
				function f(e, t) {
					return l(s(e, t), e);
				}
				function p(e, t, n, r, i, a, o, s) {
					for (var c = n * o, l = i; l < a; l++) e[l] += 1 << s - 1;
					for (var u = o; u < c; u += o) for (var l = i; l < a; l++) e[u + l] += e[u + l - o];
					for (var d = 1; d < r; d++) {
						for (var f = d * c, l = i; l < a; l++) e[f + l] += e[f + l - c];
						for (var u = o; u < c; u += o) for (var l = i; l < a; l++) {
							var p = f + u + l, m = p - c, h = e[p - o], g = 0;
							if (t == 0) g = 0;
							else if (t == 1) g = h;
							else if (t == 2) g = e[m];
							else if (t == 3) g = e[m - o];
							else if (t == 4) g = h + (e[m] - e[m - o]);
							else if (t == 5) g = h + (e[m] - e[m - o] >>> 1);
							else if (t == 6) g = e[m] + (h - e[m - o] >>> 1);
							else if (t == 7) g = h + e[m] >>> 1;
							else throw t;
							e[p] += g;
						}
					}
				}
				return function(a) {
					if (e = a, t = 0, r() != 65496) throw "e";
					for (var o = [], s = 0, l = 0, u = 0, m = [], h = [], g = [], _ = 0, v = 0, y = 0;;) {
						var b = r();
						if (b == 65535) t--;
						else {
							var x = r();
							if (b == 65475) {
								l = n(), v = r(), y = r(), _ = n();
								for (var S = 0; S < _; S++) {
									var C = n(), w = n();
									if (n() != 0) throw "e";
									o[C] = [
										S,
										w >> 4,
										w & 15
									];
								}
							} else if (b == 65476) for (var T = t + x - 2; t < T;) i(h);
							else if (b == 65498) {
								t++;
								for (var S = 0; S < _; S++) {
									var E = o[n()];
									g[E[0]] = h[n() >>> 4], m[E[0]] = E.slice(1);
								}
								s = n(), t += 2;
								break;
							} else b == 65501 ? u = r() : t += x - 2;
						}
					}
					var D = new (l > 8 ? Uint16Array : Uint8Array)(v * y * _), O = {
						b: 0,
						f: 0,
						c: s == 8,
						a: t,
						data: e,
						d: e.length,
						e: u
					};
					if (O.c) (function(n, r, i, a, o) {
						for (var s = e.length - t, l = 0; l < s; l += 4) {
							var u = e[t + l];
							e[t + l] = e[t + l + 3], e[t + l + 3] = u;
							var u = e[t + l + 1];
							e[t + l + 1] = e[t + l + 2], e[t + l + 2] = u;
						}
						for (var d = 0; d < o; d++) for (var p = 32768, m = 32768, h = 0; h < r; h += 2) {
							var g = c(a, i), _ = c(a, i);
							g != 0 && (p += f(g, i)), _ != 0 && (m += f(_, i)), n[d * r + h] = p & 65535, n[d * r + h + 1] = m & 65535;
						}
					})(D, y * _, O, g[0], v);
					else {
						for (var k = [], A = 0, j = 0, S = 0; S < _; S++) {
							var M = m[S], N = M[0], P = M[1];
							N > A && (A = N), P > j && (j = P), k.push(N * P);
						}
						if (A != 1 || j != 1) {
							if (_ != 3 || k[1] != 1 || k[2] != 1 || A != 2 || j != 1 && j != 2) throw "e";
							for (var F = [], I = 0, S = 0; S < _; S++) {
								for (var L = 0; L < k[S]; L++) F.push(g[S]);
								I += k[S];
							}
							var R = y / A, z = v / j, B = R * z;
							d(D, R * I, O, F, I, z), p(D, s, R, z, I - 2, I, I, l);
							var V = new Uint16Array(B * k[0]);
							if (A == 2 && j == 2) {
								for (var S = 0; S < B; S++) V[4 * S] = D[6 * S], V[4 * S + 1] = D[6 * S + 1], V[4 * S + 2] = D[6 * S + 2], V[4 * S + 3] = D[6 * S + 3];
								p(V, s, R * 4, z, 0, 1, 1, l);
								for (var S = 0; S < B; S++) D[6 * S] = V[4 * S], D[6 * S + 1] = V[4 * S + 1], D[6 * S + 2] = V[4 * S + 2], D[6 * S + 3] = V[4 * S + 3];
							}
							if (A == 2 && j == 1) {
								for (var S = 0; S < B; S++) V[2 * S] = D[4 * S], V[2 * S + 1] = D[4 * S + 1];
								p(V, s, R * 2, z, 0, 1, 1, l);
								for (var S = 0; S < B; S++) D[4 * S] = V[2 * S], D[4 * S + 1] = V[2 * S + 1];
							}
							for (var H = D.slice(0), P = 0; P < v; P++) if (j == 2) for (var N = 0; N < y; N++) {
								var U = (P * y + N) * _, W = ((P >>> 1) * R + (N >>> 1)) * I, G = (P & 1) * 2 + (N & 1);
								D[U] = H[W + G], D[U + 1] = H[W + 4], D[U + 2] = H[W + 5];
							}
							else for (var N = 0; N < y; N++) {
								var U = (P * y + N) * _, W = (P * R + (N >>> 1)) * I, G = N & 1;
								D[U] = H[W + G], D[U + 1] = H[W + 2], D[U + 2] = H[W + 3];
							}
						} else if (d(D, y * _, O, g, _, v), u == 0) p(D, s, y, v, 0, _, _, l);
						else for (var K = Math.floor(u / y), P = 0; P < v; P += K) {
							var q = D.slice(P * y * _, (P + K) * y * _);
							p(q, s, y, K, 0, _, _, l), D.set(q, P * y * _);
						}
					}
					return D;
				};
			}(), (function() {
				function e(e) {
					for (var t = [
						[],
						[],
						[]
					], n = Math.max(2, e.w + 32 >>> 6), r = 0; r < 3; r++) for (var i = 0; i < 41; i++) t[r][i] = [n, 1];
					return t;
				}
				function n(e, t) {
					var n = 0, r = 8 - e.a;
					if (e.j, e.a, t) {
						if (t >= r) do
							n <<= r, t -= r, n |= e[e.j] & (1 << r) - 1, e.j++, r = 8;
						while (t >= 8);
						t && (n <<= t, r -= t, n |= e[e.j] >>> r & (1 << t) - 1), e.a = 8 - r;
					}
					return n;
				}
				function r(e, t, r, i, a, o, s, c) {
					c ??= 0;
					var l = o + 1, u = l % 2, d = 0, f, p, m = i[a], h = i[a - 1], g = i[a - 2][l], _ = h[l - 1], v = h[l], y = h[l + 1], b = m[l - 1], x = m[l + 1], S = Math.abs, C, w, T, E;
					if (u && (C = S(y - v), w = S(g - v), T = S(_ - v)), u) {
						if (E = C > T && w < C ? g + _ : C < T && w < T ? g + y : y + _, E = E + 2 * v >>> 2, c) {
							m[l] = E;
							return;
						}
						f = t.t * t.c[e.g + v - g] + t.c[e.g + _ - v];
					} else E = v > _ && v > y || v < _ && v < y ? x + b + 2 * v >>> 2 : b + x >>> 1, f = t.t * t.c[e.g + v - _] + t.c[e.g + _ - b];
					p = S(f);
					var D = function(e) {
						for (var t = -1, n = 0; !n; t++) n = e[e.j] >>> 7 - e.a & 1, e.a++, e.a &= 7, e.a || e.j++;
						return t;
					}(r);
					if (D < e.n - t.v - 1) {
						var O = function(e, t) {
							var n = 0;
							if (t < e) for (; n <= 14 && t << ++n < e;);
							return n;
						}(s[p][0], s[p][1]);
						d = n(r, O) + (D << O);
					} else d = n(r, t.v) + 1;
					d = d & 1 ? -1 - (d >>> 1) : d >>> 1, s[p][0] += S(d), s[p][1] == e.f && (s[p][0] >>>= 1, s[p][1] >>>= 1), s[p][1]++, E = f < 0 ? E - d : E + d, e.i && (E < 0 ? E += t.w : E > e.g && (E -= t.w)), m[l] = E >= 0 ? Math.min(E, e.g) : 0;
				}
				function i(e, t, n) {
					for (var r = e[0].length, i = t; i <= n; i++) e[i][0] = e[i - 1][1], e[i][r - 1] = e[i - 1][r - 2];
				}
				function a(e) {
					i(e, 7, 12), i(e, 2, 4), i(e, 15, 17);
				}
				function o(e, t, n, i, o, s, c, l, u, d, f, p, m) {
					for (var h = 0, g = 1, _ = o < 13 && o > 4; g < e.m;) h < e.m && (r(e, t, n, i, o, h, c[u], e.h && (_ && d || !_ && (f || (h & p) == m))), r(e, t, n, i, s, h, c[u], e.h && (!_ && d || _ && (f || (h & p) == m))), h += 2), h > 8 && (r(e, t, n, i, o, g, l[u]), r(e, t, n, i, s, g, l[u]), g += 2);
					a(i);
				}
				function s(e, t, n, r, i, a) {
					o(e, t, n, r, 2, 7, i, a, 0, 0, 1, 0, 8), o(e, t, n, r, 8, 15, i, a, 1, 0, 1, 0, 8), o(e, t, n, r, 3, 9, i, a, 2, 1, 0, 3, 0), o(e, t, n, r, 10, 16, i, a, 0, 0, 0, 3, 2), o(e, t, n, r, 4, 11, i, a, 1, 0, 0, 3, 2), o(e, t, n, r, 12, 17, i, a, 2, 1, 0, 3, 0);
				}
				function c(e, t, n, r, i, a) {
					var o = a.length, s = e.l;
					i + 1 == e.s && (s = e.e - i * e.l);
					for (var c = 6 * e.e * r + i * e.l, l = 0; l < 6; l++) {
						for (var u = 0; u < s; u++) {
							var d = a[l % o][u % o], f = d == 0 ? 2 + (l >>> 1) : d == 2 ? 15 + (l >>> 1) : 7 + l, p = e.h ? (u * 2 / 3 & 0x7ffffffe | u % 3 & 1) + (u % 3 >>> 1) : u >>> 1;
							t[c + u] = n[f][p + 1];
						}
						c += e.e;
					}
				}
				t._decompressRAF = function(n, r) {
					var i = function(e) {
						var n = t._binBE.readUshort, r = {
							b: n(e, 0),
							i: e[2],
							C: e[3],
							u: e[4],
							q: n(e, 5),
							k: n(e, 7),
							e: n(e, 9),
							l: n(e, 11),
							s: e[13],
							d: n(e, 14)
						};
						if (r.b != 18771 || r.i > 1 || r.q < 6 || r.q % 6 || r.e < 768 || r.e % 24 || r.l != 768 || r.k < r.l || r.k % r.l || r.k - r.e >= r.l || r.s > 16 || r.s != r.k / r.l || r.s != Math.ceil(r.e / r.l) || r.d != r.q / 6 || r.u != 12 && r.u != 14 && r.u != 16 || r.C != 16 && r.C != 0) throw "Invalid data";
						if (r.i == 0) throw "Not implemented. We need this file!";
						return r.h = r.C == 16, r.m = (r.h ? r.l * 2 / 3 : r.l >>> 1) | 0, r.A = r.m + 2, r.f = 64, r.g = (1 << r.u) - 1, r.n = 4 * r.u, r;
					}(n), o = function(e, n) {
						var r = Array(n.s), i = 4 * n.s, a = 16 + i;
						i & 12 && (a += 16 - (i & 12));
						for (var o = 0, s = 16; o < n.s; s += 4) {
							var c = t._binBE.readUint(e, s);
							r[o] = e.slice(a, a + c), r[o].j = 0, r[o].a = 0, a += c, o++;
						}
						if (a != e.length) throw "Invalid data";
						return r;
					}(n, i), l = function(e) {
						var t = { c: new Int8Array(2 << e.u) };
						return function(e, t, n) {
							var r = [
								t,
								18,
								67,
								276,
								n
							];
							e.o = t, e.w = (r[4] + 0) / 1 + 1 | 0, e.v = Math.ceil(Math.log2(e.w)), e.t = 9, function(e, t) {
								for (var n = -t[4], r = 0; n <= t[4]; r++, n++) e[r] = n <= -t[3] ? -4 : n <= -t[2] ? -3 : n <= -t[1] ? -2 : n < -t[0] ? -1 : n <= t[0] ? 0 : n < t[1] ? 1 : n < t[2] ? 2 : n < t[3] ? 3 : 4;
							}(e.c, r);
						}(t, 0, e.g), t;
					}(i), u = new Int16Array(i.e * i.q);
					r ??= i.h ? [
						[
							1,
							1,
							0,
							1,
							1,
							2
						],
						[
							1,
							1,
							2,
							1,
							1,
							0
						],
						[
							2,
							0,
							1,
							0,
							2,
							1
						],
						[
							1,
							1,
							2,
							1,
							1,
							0
						],
						[
							1,
							1,
							0,
							1,
							1,
							2
						],
						[
							0,
							2,
							1,
							2,
							0,
							1
						]
					] : [[0, 1], [3, 2]];
					for (var d = [
						[0, 3],
						[1, 4],
						[5, 11],
						[6, 12],
						[13, 16],
						[14, 17]
					], f = [], p = 0; p < 18; p++) f[p] = new Uint16Array(i.A);
					for (var m = 0; m < i.s; m++) {
						for (var h = e(l), g = e(l), p = 0; p < 18; p++) for (var _ = 0; _ < i.A; _++) f[p][_] = 0;
						for (var v = 0; v < i.d; v++) {
							s(i, l, o[m], f, h, g);
							for (var p = 0; p < 6; p++) for (var _ = 0; _ < i.A; _++) f[d[p][0]][_] = f[d[p][1]][_];
							c(i, u, f, v, m, r);
							for (var p = 2; p < 18; p++) if ([
								5,
								6,
								13,
								14
							].indexOf(p) == -1) for (var _ = 0; _ < i.A; _++) f[p][_] = 0;
							a(f);
						}
					}
					return u;
				};
			})();
		}
	})();
})))(), 1), k = null, 
// src/samples.ts
A = (e, t) => Number(e[t]?.[0] ?? 0);
function j(e) {
	let t = A(e, "t256") || Number(e.width ?? 0), n = A(e, "t257") || Number(e.height ?? 0);
	return t > 0 && n > 0 ? {
		width: t,
		height: n
	} : {
		width: 0,
		height: 0
	};
}
var M = {
	whiteIsZero: 0,
	blackIsZero: 1,
	rgb: 2,
	palette: 3,
	separated: 5,
	ycbcr: 6,
	cieLab: 8,
	iccLab: 9
}, N = {
	[M.whiteIsZero]: 1,
	[M.blackIsZero]: 1,
	[M.rgb]: 3,
	[M.separated]: 4,
	[M.cieLab]: 3,
	[M.iccLab]: 3
}, P = /* @__PURE__ */ new Set([
	M.separated,
	M.cieLab,
	M.iccLab
]), F = {
	unsignedInteger: 1,
	signedInteger: 2,
	float: 3
}, I = 2, L = 1, R = {
	none: 1,
	horizontal: 2,
	float: 3
}, z = {
	none: 1,
	jpeg: 7
}, B = /* @__PURE__ */ new Set([
	z.none,
	5,
	8,
	32946,
	32773
]), V = (e) => e > 8 && e < 16, H = (e) => e.t262 ? A(e, "t262") : M.rgb, U = (e) => N[e] ?? 1, W = (e) => A(e, "t339") || F.unsignedInteger;
function G(e, t) {
	if (t === 1) return;
	let n = e.byteLength >> 1;
	if (t === 2) {
		let t = new Uint16Array(e.buffer, e.byteOffset, n);
		for (let e = 0; e < n; e++) t[e] = t[e] << 8 | t[e] >> 8;
		return;
	}
	let r = new DataView(e.buffer, e.byteOffset, e.byteLength);
	for (let t = 0; t + 4 <= e.byteLength; t += 4) r.setUint32(t, r.getUint32(t), !0);
}
function K(e, t, n, r) {
	let { bytesEach: i, predictor: a, littleEndian: o } = n, s = r / i;
	if (a === R.horizontal) {
		o || G(e, i);
		let n = i === 4 ? new Uint32Array(e.buffer, e.byteOffset, e.byteLength >> 2) : new Uint16Array(e.buffer, e.byteOffset, e.byteLength >> 1);
		for (let e = 0; e < n.length; e += s) for (let r = e + t; r < e + s; r++) n[r] += n[r - t];
		return;
	}
	let c = new Uint8Array(r);
	for (let n = 0; n < e.length; n += r) {
		for (let i = n + t; i < n + r; i++) e[i] += e[i - t];
		c.set(e.subarray(n, n + r));
		for (let t = 0; t < s; t++) for (let r = 0; r < i; r++) e[n + t * i + r] = c[(i - 1 - r) * s + t];
	}
}
var q = (e, t, n) => t === 4 ? new Uint32Array(e.buffer, e.byteOffset, n) : t === 2 ? new Uint16Array(e.buffer, e.byteOffset, n) : new Uint8Array(e.buffer, e.byteOffset, n);
function ee(e, t, n, r) {
	let i = new Uint16Array(n * r), a = Math.ceil(n * t / 8), o = 2 ** t - 1;
	for (let s = 0, c = 0; s < r; s++) {
		let r = s * a, l = 0, u = 0;
		for (let a = 0; a < n; a++) {
			for (; u < t;) l = (l << 8 | e[r++]) & 0xffffff, u += 8;
			u -= t, i[c++] = Math.round((l >> u & o) * 65535 / o);
		}
	}
	return i;
}
var te = [255, 216], J = [255, 217], Y = [
	255,
	238,
	0,
	14,
	65,
	100,
	111,
	98,
	101,
	0,
	100,
	0,
	0,
	0,
	0,
	0
];
function X(e, t, n) {
	let { JpegDecoder: r } = O, i = new r(), a = Uint8Array.from(t ?? []), o = a.length >= 4 && a.at(-2) === J[0] && a.at(-1) === J[1] ? -2 : void 0, s = [...n === 3 ? Y : [], ...a.subarray(2, o)];
	i.parse(s.length ? Uint8Array.from([
		...te,
		...s,
		...e.subarray(2)
	]) : e);
	let { width: c, height: l } = i;
	return i.getData({
		width: c,
		height: l,
		forceRGB: !1,
		isSourcePDF: !0
	});
}
// src/tiff.ts
var ne = 268435456, Z = (e) => {
	let { width: t, height: n } = j(e);
	return t * n;
}, re = (e) => (A(e, "t254") & 1) == 1;
function ie(e, t, n) {
	let { width: r, height: i } = j(t), a = e.flatMap((e) => e.subIFD ?? []), o;
	for (let s of [...e, ...a]) {
		if (s === t || !re(s)) continue;
		let e = j(s);
		!(Math.abs(e.width * i - e.height * r) <= .01 * r * i) || Math.max(e.width, e.height) < n || e.width >= r || o && Z(s) >= Z(o) || (o = s);
	}
	return o;
}
function ae(e, t) {
	O.decodeImage(e, t);
	let { width: n, height: r } = t, i = function(e) {
		let { width: t, height: n } = e;
		if (!t || !n) return null;
		let r = O.toRGBA8(e), i = t * n * 4;
		return r.length < i ? null : r.buffer instanceof ArrayBuffer ? new Uint8ClampedArray(r.buffer, r.byteOffset, i) : new Uint8ClampedArray(r.subarray(0, i));
	}(t);
	return i && {
		data: i,
		width: n,
		height: r,
		channels: 4,
		bitDepth: 8,
		colourModel: "rgb"
	};
}
var oe = /* @__PURE__ */ new Set([
	M.whiteIsZero,
	M.blackIsZero,
	M.rgb,
	M.palette,
	M.ycbcr
]), Q = 2, se = (e) => e === M.separated ? "cmyk" : e === M.cieLab ? "lab" : e === M.iccLab ? "icc-lab" : "rgb", ce = (e) => e instanceof Error && /allocation failed|out of memory|could not be allocated/i.test(e.message);
function le(e, { eightBit: t = !1, minLongEdge: n } = {}) {
	let r = (n, r) => t ? ae(e, n) : function(e, t, n) {
		let r = function(e, t) {
			let { width: n, height: r } = j(t), i = H(t), a = N[i], o = t.t258 ?? [], s = A(t, "t277") || 1, c = W(t), l = c === F.float, u = o[0], d = A(t, "t259") || z.none, f = s > 1 && A(t, "t284") === I, p = i === M.cieLab || i === M.iccLab, m = u === 8 && (f || P.has(i)), h = A(t, "t317") || R.none, g = V(u) && h === R.none && !p;
			if (n === 0 || a === void 0 || s < a || !o.every((e) => e === u) || !(l ? u === 16 || u === 32 : u === 16 || m || g) || !(l || c === F.unsignedInteger || p && c === F.signedInteger) || i === M.separated && (A(t, "t332") || L) !== L) return null;
			let _ = d === z.jpeg && u === 8 && s === a && !f;
			return !B.has(d) && !_ ? null : {
				width: n,
				height: r,
				channels: s,
				colours: a,
				depth: u,
				bytesEach: u === 32 ? 4 : u > 8 ? 2 : 1,
				float: l,
				littleEndian: new DataView(e).getUint8(0) === 73,
				predictor: h,
				compression: d,
				tiled: t.t322 !== void 0,
				planar: f
			};
		}(e, t), i = H(t), a = t.t34675 ?? n.t34675, o = U(i), s = (A(t, "t277") || 1) > o && A(t, "t338") === Q, c = r !== null || W(t) === F.unsignedInteger, l = (i === M.separated ? r !== null : c && oe.has(i)) && a instanceof Uint8Array ? { icc: a.slice() } : {};
		if (!r) {
			let n = ae(e, t);
			return n && {
				...n,
				...l,
				...s ? { alpha: 3 } : {}
			};
		}
		let { width: u, height: d, channels: f, float: p, bytesEach: m } = r, h = function(e, t, n) {
			let r = function(e, t, n) {
				let { width: r, height: i, channels: a, bytesEach: o, float: s, littleEndian: c, predictor: l, planar: u, compression: d, depth: f } = n;
				if (u || V(f) || d === z.jpeg || s && l !== R.none) return function(e, t, n) {
					let { width: r, height: i, channels: a, bytesEach: o, float: s, littleEndian: c, tiled: l, planar: u, compression: d, depth: f } = n, p = l ? A(t, "t322") : r, m = l ? A(t, "t323") : Math.min(A(t, "t278") || i, i), h = t[l ? "t324" : "t273"] ?? t.t273, g = t[l ? "t325" : "t279"] ?? t.t279;
					if (!h || p < 1 || m < 1) return null;
					let _ = Math.ceil(r / p), v = Math.ceil(i / m), y = u ? a : 1, b = u ? 1 : a;
					if (h.length < _ * v * y) return null;
					let x = n.predictor !== R.none, S = s && x, C = V(f), w = C ? Math.ceil(p * b * f / 8) : p * b * o, T = q(new Uint8Array(r * i * a * o), o, r * i * a);
					for (let s = 0; s < _ * v * y; s++) {
						let u = s % (_ * v), y = Math.floor(s / (_ * v)), x = u % _ * p, E = Math.floor(u / _) * m, D = l ? m : Math.min(m, i - E), k = g?.[s] ?? w * D, A;
						if (k === 0) continue;
						if (d === z.jpeg) A = X(new Uint8Array(e, h[s], k), t.t347, a);
						else {
							let r = {
								t256: [C ? w : p],
								t257: [D],
								t258: [C ? 8 : o * 8],
								t259: [d],
								t262: [M.blackIsZero],
								...t.t266 ? { t266: t.t266 } : {},
								t273: [h[s]],
								t277: [C ? 1 : b],
								t278: [D],
								t279: [k],
								t317: [S ? R.none : n.predictor]
							};
							O.decodeImage(e, r), A = r.data, S ? (o === 2 && !c && G(A, o), K(A, b, n, w)) : o === 4 && !c && G(A, o);
						}
						if (A.byteLength < w * D) return null;
						let j = C ? ee(A, f, p * b, D) : q(A, o, p * b * D), N = Math.min(p, r - x) * b, P = a / b;
						for (let e = 0; e < Math.min(D, i - E); e++) {
							let t = e * p * b, n = ((E + e) * r + x) * a + y;
							if (P === 1) T.set(j.subarray(t, t + N), n);
							else for (let e = 0; e < N; e++) T[n + e * P] = j[t + e];
						}
					}
					return T;
				}(e, t, n);
				let p = l === R.none ? function(e, t, n, r) {
					let { height: i, bytesEach: a, tiled: o, compression: s } = n, c = t.t273;
					if (o || !c || s !== z.none) return null;
					let l = Math.min(A(t, "t278") || i, i), u = r * i, d = r * l;
					if (l < 1 || c.length !== Math.ceil(i / l) || c.some((t, n) => t + Math.min(d, u - n * d) > e.byteLength)) return null;
					let [f] = c;
					if (c.every((e, t) => e === f + t * d)) return f % a === 0 ? new Uint8Array(e, f, u) : new Uint8Array(e.slice(f, f + u));
					let p = new Uint8Array(u);
					return c.forEach((t, n) => {
						p.set(new Uint8Array(e, t, Math.min(d, u - n * d)), n * d);
					}), p;
				}(e, t, n, r * a * o) : null;
				p ? !c && o > 1 && (p.buffer === e && (p = p.slice()), G(p, o)) : (O.decodeImage(e, t), p = t.data, o === 4 && !c && G(p, o));
				let m = r * i * a;
				return p.byteLength < m * o ? null : q(p, o, m);
			}(e, t, n);
			return r ? r instanceof Uint32Array ? new Float32Array(r.buffer, r.byteOffset, r.length) : n.float && r instanceof Uint16Array ? function(e) {
				let t = function() {
					if (k) return k;
					let e = /* @__PURE__ */ new Float32Array(65536);
					for (let t = 0; t < 65536; t++) {
						let n = t & 32768 ? -1 : 1, r = t >>> 10 & 31, i = t & 1023;
						r === 0 ? e[t] = n * i * 2 ** -24 : r === 31 ? e[t] = i ? NaN : n * 1e400 : e[t] = n * (1 + i / 1024) * 2 ** (r - 15);
					}
					return k = e;
				}(), n = new Float32Array(e.length);
				for (let r = 0; r < e.length; r++) n[r] = t[e[r]];
				return n;
			}(r) : r : null;
		}(e, t, r);
		if (!h) return null;
		let g = p ? 32 : m === 2 ? 16 : 8;
		if (i === M.whiteIsZero) {
			let e = p ? 1 : 2 ** g - 1;
			for (let t = 0; t < h.length; t += f) h[t] = e - h[t];
		}
		let _ = s ? { alpha: o } : {};
		return {
			data: h,
			width: u,
			height: d,
			channels: f,
			bitDepth: g,
			colourModel: se(i),
			...l,
			..._
		};
	}(e, n, r);
	try {
		let t = O.decode(e);
		if (!t.length) return null;
		let i = t[0];
		for (let e of t) Z(e) > Z(i) && (i = e);
		if (Z(i) > ne) return null;
		let a = n === void 0 ? void 0 : ie(t, i, n);
		if (a) try {
			let e = r(a, i), { width: t, height: n } = j(i);
			if (e) return {
				...e,
				sourceWidth: t,
				sourceHeight: n
			};
		} catch {}
		let o = r(i, i);
		return o && {
			...o,
			sourceWidth: o.width,
			sourceHeight: o.height
		};
	} catch (e) {
		if (ce(e)) throw e;
		return null;
	}
}
// src/worker.ts
var ue = self;
function de(e) {
	let { data: t } = e;
	return t.byteOffset === 0 && t.byteLength === t.buffer.byteLength ? e : {
		...e,
		data: t.slice()
	};
}
ue.onmessage = ({ data: { bytes: e, request: t } }) => {
	try {
		let n = le(e, t);
		if (!n) {
			ue.postMessage({
				ok: !1,
				reason: "the file isn't a TIFF that can be read"
			}, []);
			return;
		}
		let r = de(n);
		ue.postMessage({
			ok: !0,
			image: r
		}, [r.data.buffer]);
	} catch (e) {
		ue.postMessage({
			ok: !1,
			reason: e instanceof Error ? e.message : String(e),
			outOfMemory: !0
		}, []);
	}
};
