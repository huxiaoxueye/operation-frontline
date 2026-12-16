/* =========================================================================
 * audio.js — 程序化音效合成（Web Audio，无任何外部音频资源）
 *   目的：保持 dist/index.html 零依赖单文件，同时为开火/炮击/轰炸/飞行
 *        提供即时反馈。全部音色由振荡器 + 噪声缓冲实时合成。
 *   接口：QW_AUDIO.unlock() / .play(name, opt) / .toggle() / .enabled
 * ========================================================================= */
(function (global) {
  'use strict';

  var ctx = null;          // AudioContext（首次用户手势后创建）
  var master = null;       // 总线增益
  var noiseBuf = null;     // 复用噪声缓冲
  var enabled = true;      // 静音开关
  var volume = 0.32;
  var lastAt = {};         // 同名音效节流

  function now() { return ctx ? ctx.currentTime : 0; }

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }

  function noise() {
    if (noiseBuf) return noiseBuf;
    var len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  function env(node, t0, a, peak, dur) {
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    node.connect(g);
    g.connect(master);
    return g;
  }

  function noiseBurst(t0, dur, peak, type, freq, q, sweepTo) {
    var src = ctx.createBufferSource();
    src.buffer = noise();
    src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t0);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
    f.Q.value = q === undefined ? 1 : q;
    src.connect(f);
    env(f, t0, 0.008, peak, dur);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    return src;
  }

  function tone(t0, dur, peak, type, f0, f1) {
    var o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    env(o, t0, 0.01, peak, dur);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  var LIB = {
    /* 直瞄开火：短促爆音 + 轻脆金属尾音 */
    gun: function (t) {
      noiseBurst(t, 0.10, 0.55, 'bandpass', 1800, 1.1);
      tone(t, 0.10, 0.35, 'square', 220, 70);
    },
    /* 曲射炮击：低频滑落 + 破空噪声 */
    shell: function (t) {
      tone(t + 0.16, 0.34, 0.5, 'sine', 190, 52);
      noiseBurst(t + 0.16, 0.30, 0.4, 'lowpass', 900, 0.7, 260);
    },
    /* 火箭/导弹发射：上扫尾焰 + 隆隆 */
    rocket: function (t) {
      noiseBurst(t, 0.55, 0.42, 'bandpass', 260, 0.9, 1900);
      tone(t, 0.45, 0.32, 'sawtooth', 70, 130);
    },
    /* 命中爆炸（中小） */
    hit: function (t) {
      tone(t, 0.28, 0.45, 'sine', 150, 45);
      noiseBurst(t, 0.26, 0.4, 'lowpass', 1500, 0.6, 300);
    },
    /* 重爆（轰炸 / 火力节点落点） */
    boom: function (t) {
      tone(t, 0.62, 0.6, 'sine', 110, 28);
      noiseBurst(t, 0.5, 0.5, 'lowpass', 2200, 0.5, 220);
      noiseBurst(t + 0.05, 0.3, 0.18, 'highpass', 1200, 0.8);
    },
    /* 未命中：闷响 */
    miss: function (t) {
      tone(t, 0.18, 0.18, 'sine', 120, 70);
    },
    /* 飞机掠过：带通噪声上扫下扫 */
    aircraft: function (t) {
      noiseBurst(t, 1.1, 0.26, 'bandpass', 420, 2.2, 900);
      noiseBurst(t + 0.15, 0.9, 0.16, 'bandpass', 1600, 3.0, 500);
    },
    /* 被拦截：两声告警蜂鸣 */
    intercept: function (t) {
      tone(t, 0.09, 0.28, 'square', 880, 880);
      tone(t + 0.14, 0.09, 0.28, 'square', 660, 660);
    },
    /* 天基调度 / 电子压制：上行提示音 */
    ping: function (t) {
      tone(t, 0.10, 0.22, 'sine', 660, 660);
      tone(t + 0.09, 0.16, 0.22, 'sine', 990, 990);
    },
    /* 界面点击 */
    click: function (t) {
      tone(t, 0.05, 0.14, 'square', 1100, 900);
    },
    /* 胜利 / 失败 */
    win: function (t) {
      tone(t, 0.14, 0.26, 'triangle', 523, 523);
      tone(t + 0.13, 0.14, 0.26, 'triangle', 659, 659);
      tone(t + 0.26, 0.4, 0.3, 'triangle', 784, 784);
    },
    lose: function (t) {
      tone(t, 0.18, 0.24, 'triangle', 392, 392);
      tone(t + 0.16, 0.22, 0.24, 'triangle', 311, 311);
      tone(t + 0.36, 0.5, 0.26, 'triangle', 233, 196);
    }
  };

  var API = {
    /* 浏览器自动播放策略：必须由用户手势触发一次 */
    unlock: function () {
      var c = ensure();
      if (c && c.state === 'suspended') c.resume();
      return !!c;
    },
    play: function (name, opt) {
      if (!enabled) return false;
      var c = ensure();
      if (!c) return false;
      var fn = LIB[name];
      if (!fn) return false;
      var t = now() + 0.001;
      // 同名音效节流，避免一轮结算里几十次齐射把耳朵震聋
      var gap = (opt && opt.gap !== undefined) ? opt.gap : 0.045;
      if (lastAt[name] && t - lastAt[name] < gap) return false;
      lastAt[name] = t;
      try { fn(t, opt || {}); } catch (e) { return false; }
      return true;
    },
    toggle: function () {
      enabled = !enabled;
      if (enabled) API.unlock();
      return enabled;
    },
    setEnabled: function (v) { enabled = !!v; if (enabled) API.unlock(); return enabled; },
    get enabled() { return enabled; },
    get volume() { return volume; },
    set volume(v) { volume = Math.max(0, Math.min(1, v)); if (master) master.gain.value = volume; },
    names: Object.keys(LIB)
  };

  global.QW_AUDIO = API;
})(typeof window !== 'undefined' ? window : this);
