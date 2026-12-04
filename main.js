// 🌟 新增：將 MIDI 數字轉換為長號習慣的音名 (降記號)
function getNoteName(midi) {
  const notes = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const note = notes[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}


/**
 * 1. 長號 SoundFont 音源引擎
 */
class TromboneAudioEngine {
  constructor() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.filter = this.ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 2200;
    this.gainNode = this.ctx.createGain(); this.gainNode.gain.value = 0.0;
    this.filter.connect(this.gainNode); this.gainNode.connect(this.ctx.destination);
    this.isEnabled = false; this.isBlowing = false; this.baseMidi = 58;
    this.activeEnvelope = null; this.fallbackOsc = null; this.sfReady = false;
    
    if (typeof WebAudioFontPlayer !== 'undefined' && typeof _tone_0570_GeneralUserGS_sf2_file !== 'undefined') {
      this.player = new WebAudioFontPlayer(); this.preset = _tone_0570_GeneralUserGS_sf2_file;
      this.player.loader.decodeAfterLoading(this.ctx, '_tone_0570_GeneralUserGS_sf2_file'); this.sfReady = true;
    }
  }
  toggleAudioEnable() {
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.isEnabled = !this.isEnabled;
    if (!this.isEnabled) this.stopBaseNote();
    return this.isEnabled;
  }
  triggerNewNote(baseMidi, slidePos) {
    this.stopBaseNote();
    if (!this.isEnabled) return;
    this.baseMidi = Number(baseMidi);
    const centsOffset = -(slidePos - 1.0) * 100;
    const now = this.ctx.currentTime;
    if (this.sfReady) {
      this.activeEnvelope = this.player.queueWaveTable(this.ctx, this.filter, this.preset, now, this.baseMidi, 9999, 0.9);
      if (this.activeEnvelope?.audioBufferSourceNode?.detune) this.activeEnvelope.audioBufferSourceNode.detune.setValueAtTime(centsOffset, now);
    } else {
      this.fallbackOsc = this.ctx.createOscillator(); this.fallbackOsc.type = 'sawtooth';
      this.fallbackOsc.frequency.value = 440 * Math.pow(2, (this.baseMidi - 69) / 12);
      this.fallbackOsc.detune.setValueAtTime(centsOffset, now);
      this.fallbackOsc.connect(this.filter); this.fallbackOsc.start();
    }
    this.gainNode.gain.setTargetAtTime(0.88, now, 0.015);
    this.isBlowing = true;
  }
  playOrGlide(targetBaseMidi, slidePos, shouldPlay) {
    if (this.isEnabled && shouldPlay) {
      const centsOffset = -(slidePos - 1.0) * 100;
      if (this.activeEnvelope?.audioBufferSourceNode?.detune) {
        this.activeEnvelope.audioBufferSourceNode.detune.setTargetAtTime(centsOffset, this.ctx.currentTime, 0.015);
      } else if (this.fallbackOsc) {
        this.fallbackOsc.detune.setTargetAtTime(centsOffset, this.ctx.currentTime, 0.015);
      }
    }
  }
  stopBaseNote() {
    this.gainNode.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.02);
    if (this.activeEnvelope) { try { this.activeEnvelope.cancel(); } catch (e) {} this.activeEnvelope = null; }
    if (this.fallbackOsc) { try { this.fallbackOsc.stop(); this.fallbackOsc.disconnect(); } catch (e) {} this.fallbackOsc = null; }
    this.isBlowing = false;
  }
}

/**
 * 2. 長號圖片繪製
 */
const imgBody = new Image(); imgBody.src = 'trombone_body.png';
const imgSlide = new Image(); imgSlide.src = 'trombone_slide.png';

function drawImageTrombone(ctx, mouth, wrist, angle, slideDistance) {
  if (!imgBody.complete || !imgSlide.complete) return;
  ctx.save(); ctx.translate(mouth.x, mouth.y);
  ctx.drawImage(imgBody, -200, -30, imgBody.width * 0.6, imgBody.height * 0.6);
  ctx.save(); ctx.translate(slideDistance, 0); 
  ctx.drawImage(imgSlide, -60, -30, imgSlide.width * 0.6, imgSlide.height * 0.6);
  ctx.restore(); ctx.restore();
}

/**
 * 3. 雙模式把位控制與核心渲染
 */
const audioEngine = new TromboneAudioEngine();
const ctx = document.getElementById('outputCanvas').getContext('2d');
let smoothedSlidePos = 1.0; let smoothedArmLength = 300; let smoothedAngle = 0;
let isFistActive = false; let wasFistActive = false; let currentPlayingMidi = null;

function onHolisticResults(results) {
  const W = ctx.canvas.width; const H = ctx.canvas.height;
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.translate(W, 0); ctx.scale(-1, 1);
  ctx.drawImage(results.image, 0, 0, W, H); ctx.restore();

  if (!results.poseLandmarks || !results.poseLandmarks[12] || !results.poseLandmarks[16] || 
      results.poseLandmarks[12].visibility < 0.4 || results.poseLandmarks[16].visibility < 0.4) {
    audioEngine.stopBaseNote(); return;
  }

  // 更新左手泛音列 (模組呼叫)
  FreeMode.updateFromLeftHand(results.leftHandLandmarks);

  const shoulder = { x: (1 - results.poseLandmarks[12].x) * W, y: results.poseLandmarks[12].y * H };
  const elbow = { x: (1 - results.poseLandmarks[14].x) * W, y: results.poseLandmarks[14].y * H };
  const wrist = { x: (1 - results.poseLandmarks[16].x) * W, y: results.poseLandmarks[16].y * H };

  isFistActive = FreeMode.countRaisedFingers(results.rightHandLandmarks) === 0 && results.rightHandLandmarks ? true : false; 
  const fistJustClosed = isFistActive && !wasFistActive;

  smoothedArmLength = smoothedArmLength * 0.85 + Math.max(120, (Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y) + Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y)) * 0.95) * 0.15;
  smoothedAngle = (wrist.x >= shoulder.x) ? 0 : Math.PI;
  const ux = Math.cos(smoothedAngle), uy = Math.sin(smoothedAngle);
  smoothedSlidePos = smoothedSlidePos * 0.72 + (1.0 + Math.max(0, Math.min(1, Math.max(0, (wrist.x - shoulder.x) * ux + (wrist.y - shoulder.y) * uy) / smoothedArmLength)) * 6.0) * 0.28;

  let shouldTriggerSound = false;

  // --- 根據模式進行模組呼叫 ---
  if (!FreeMode.isActive) {
    shouldTriggerSound = SongMode.update(smoothedSlidePos, fistJustClosed, isFistActive, audioEngine);
  } else {
    if (fistJustClosed) {
      currentPlayingMidi = FreeMode.baseMidi; audioEngine.triggerNewNote(FreeMode.baseMidi, smoothedSlidePos);
      shouldTriggerSound = true;
    } else if (isFistActive && audioEngine.isBlowing) {
      if (currentPlayingMidi !== FreeMode.baseMidi) {
        currentPlayingMidi = FreeMode.baseMidi; audioEngine.triggerNewNote(FreeMode.baseMidi, smoothedSlidePos);
      }
      audioEngine.playOrGlide(currentPlayingMidi, smoothedSlidePos, true); shouldTriggerSound = true;
    } else if (!isFistActive) {
      audioEngine.stopBaseNote(); currentPlayingMidi = null;
    }
  }

  wasFistActive = isFistActive;

  // --- 繪製 ---
  let mouth = { x: shoulder.x, y: shoulder.y - 100 };
  if (results.faceLandmarks?.[61] && results.faceLandmarks?.[291]) mouth = { x: (1 - (results.faceLandmarks[61].x + results.faceLandmarks[291].x) / 2) * W, y: ((results.faceLandmarks[61].y + results.faceLandmarks[291].y) / 2) * H };
  else if (results.poseLandmarks[0]) mouth = { x: (1 - results.poseLandmarks[0].x) * W, y: results.poseLandmarks[0].y * H + 20 };

  const tmDx = wrist.x - mouth.x, tmDy = wrist.y - mouth.y;
  if (!window.smoothedSlideDist) window.smoothedSlideDist = Math.hypot(tmDx, tmDy);
  window.smoothedSlideDist = window.smoothedSlideDist * 0.7 + Math.hypot(tmDx, tmDy) * 0.3;

  drawImageTrombone(ctx, mouth, wrist, Math.atan2(tmDy, tmDx), window.smoothedSlideDist);
  
for (let i = 1; i <= 7; i++) {
    const cx = shoulder.x + ux * (smoothedArmLength * ((i - 1) / 6)), cy = shoulder.y + uy * (smoothedArmLength * ((i - 1) / 6));
    const currentHoverPos = Math.round(smoothedSlidePos);
    
    let isTargetLine = false;
    let isHoverLine = false;

    if (!FreeMode.isActive) {
      isTargetLine = SongMode.getCurrentTarget()?.pos === i; 
      isHoverLine = (currentHoverPos === i); 
    } else {
      isTargetLine = false; 
      isHoverLine = (currentHoverPos === i); 
    }

    // --- 1. 畫出把位線本體 ---
    ctx.beginPath(); 
    ctx.moveTo(cx - (-uy) * 45, cy - ux * 45); 
    ctx.lineTo(cx + (-uy) * 45, cy + ux * 45);
    
    if (isTargetLine && isHoverLine) {
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0, 245, 212, 1.0)'; ctx.fillStyle = '#00f5d4'; 
    } else if (isTargetLine) {
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255, 209, 102, 0.8)'; ctx.fillStyle = '#ffd166'; 
    } else if (isHoverLine) {
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; ctx.fillStyle = '#ffffff'; 
    } else {
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'; ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'; 
    }
    ctx.stroke(); // 🌟 這裡把線條畫出來

    // --- 2. 畫上方數字 ---
    ctx.textAlign = 'center'; 
    ctx.textBaseline = 'middle'; 
    if (isTargetLine && isHoverLine) ctx.font = 'bold 36px sans-serif';
    else if (isTargetLine || isHoverLine) ctx.font = 'bold 32px sans-serif';
    else ctx.font = 'bold 18px sans-serif';
    
    ctx.fillText(i, cx - (-uy) * 75, cy - ux * 75);

    // --- 3. 畫下方音名 ---
    const noteMidi = FreeMode.baseMidi - (i - 1);
    const noteName = getNoteName(noteMidi);

    if (isTargetLine && isHoverLine) ctx.font = 'bold 24px sans-serif';
    else if (isTargetLine || isHoverLine) ctx.font = 'bold 20px sans-serif';
    else ctx.font = 'bold 16px sans-serif';
    
    ctx.fillText(noteName, cx + (-uy) * 75, cy + ux * 75);
  }

  // 畫面上方提示列
  ctx.fillStyle = 'rgba(18, 21, 28, 0.85)'; ctx.fillRect(0, 0, W, 68);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
  
  if (!FreeMode.isActive) {
    const targetNote = SongMode.getCurrentTarget();
    if (targetNote) {
      const text = window.currentLang === 'zh' 
        ? `🎵 闖關模式 [${SongMode.currentIndex + 1} / ${SongMode.notes.length}]  請對準【 第 ${targetNote.pos} 把位 】並 ✊ 握拳`
        : `🎵 Song Mode [${SongMode.currentIndex + 1} / ${SongMode.notes.length}]  Aim for【 Pos ${targetNote.pos} 】& ✊ Fist`;
      ctx.fillText(text, W / 2, 43);
    }
  } else {
    const overtoneEn = FreeMode.overtoneName.replace('第一泛音', '1st Overtone').replace('第二泛音', '2nd Overtone').replace('第三泛音', '3rd Overtone').replace('第四泛音', '4th Overtone');
    const text = window.currentLang === 'zh'
      ? `🎺 自由模式：右手比數字 (1~4) 觸發音符並切換音高 (目前: ${FreeMode.overtoneName}) ｜ ✊ 握拳停止`
      : `🎺 Free Mode: Right hand shows 1-4 for pitch (${overtoneEn}) | ✊ Fist to stop`;
    ctx.fillText(text, W / 2, 43);
  }
}

// ==========================================
// 4. 事件綁定與啟動 (包含雙語連動設定)
// ==========================================
window.currentLang = 'zh';

const langToggleBtn = document.getElementById('langToggleBtn');
const soundBtn = document.getElementById('soundToggleBtn');
const midiText = document.getElementById('midiText');
const modeToggleBtn = document.getElementById('modeToggleBtn');
const midiFileInput = document.getElementById('midiFileInput');

// 語言切換邏輯
if (langToggleBtn) {
  langToggleBtn.addEventListener('click', () => {
    window.currentLang = (window.currentLang === 'zh') ? 'en' : 'zh';
    const isSoundActive = audioEngine.isEnabled;
    
    if (window.currentLang === 'en') {
      if (soundBtn) soundBtn.textContent = isSoundActive ? '🔊 Sound Enabled' : '🔇 1. Click to Enable Sound (Required)';
      if (midiText) midiText.textContent = "🎵 2. Load MIDI File";
      if (modeToggleBtn) modeToggleBtn.textContent = FreeMode.isActive ? "🔄 3. Mode: Free" : "🔄 3. Mode: Song";
    } else {
      if (soundBtn) soundBtn.textContent = isSoundActive ? '🔊 音源已啟用' : '🔇 1. 點擊啟用長號音源 (必點)';
      if (midiText) midiText.textContent = "🎵 2. 載入 MIDI 曲目";
      if (modeToggleBtn) modeToggleBtn.textContent = FreeMode.isActive ? "🔄 3. 切換：自由模式" : "🔄 3. 切換：闖關模式";
    }
  });
}

// 音源切換邏輯
if (soundBtn) {
  soundBtn.addEventListener('click', (e) => {
    const active = audioEngine.toggleAudioEnable();
    e.target.classList.toggle('active', active);
    
    if (window.currentLang === 'en') {
      e.target.textContent = active ? '🔊 Sound Enabled' : '🔇 1. Click to Enable Sound (Required)';
    } else {
      e.target.textContent = active ? '🔊 音源已啟用' : '🔇 1. 點擊啟用長號音源 (必點)';
    }
  });
}

// 模式切換邏輯
if (modeToggleBtn) {
  modeToggleBtn.addEventListener('click', (e) => {
    const isActive = FreeMode.toggle();
    
    if (window.currentLang === 'en') {
      e.target.textContent = isActive ? '🔄 3. Mode: Free' : '🔄 3. Mode: Song';
    } else {
      e.target.textContent = isActive ? '🔄 3. 切換：自由模式' : '🔄 3. 切換：闖關模式';
    }
  });
}

// 載入 MIDI 檔案邏輯
if (midiFileInput) {
  midiFileInput.addEventListener('change', (e) => {
    SongMode.processMidiFile(e.target.files[0], (noteCount) => {
      if (FreeMode.isActive) {
        FreeMode.toggle();
        if (modeToggleBtn) {
          modeToggleBtn.textContent = window.currentLang === 'en' ? '🔄 3. Mode: Song' : '🔄 3. 切換：闖關模式';
        }
      }
      const alertMsg = window.currentLang === 'en' 
        ? `✅ Song loaded successfully! Extracted ${noteCount} notes.` 
        : `✅ 成功載入曲目！共解析出 ${noteCount} 個音符。`;
      alert(alertMsg);
    });
    e.target.value = ''; 
  });
}

SongMode.initDemoSong(); // 啟動預設示範曲

// MediaPipe 攝影機設定
const videoEl = document.getElementById('inputVideo');
const holistic = new Holistic({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}` });
holistic.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
holistic.onResults(onHolisticResults);
const camera = new Camera(videoEl, { onFrame: async () => { await holistic.send({ image: videoEl }); }, width: 1280, height: 720 });
camera.start();