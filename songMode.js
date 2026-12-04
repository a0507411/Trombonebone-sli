/**
 * songMode.js
 * 負責處理「闖關模式」的狀態、MIDI 檔案解析與音符闖關邏輯
 */
const SongMode = {
  notes: [],
  currentIndex: 0,
  cooldownFrames: 0,
  currentPlayingMidi: null,

  TROMBONE_MAP: {
    65: [{ pos: 1, baseMidi: 65, name: 'F4' }], 64: [{ pos: 2, baseMidi: 65, name: 'E4' }], 63: [{ pos: 3, baseMidi: 65, name: 'Eb4' }],
    62: [{ pos: 1, baseMidi: 62, name: 'D4' },  { pos: 4, baseMidi: 65, name: 'D4' }],
    61: [{ pos: 2, baseMidi: 62, name: 'Db4' }, { pos: 5, baseMidi: 65, name: 'Db4' }],
    60: [{ pos: 3, baseMidi: 62, name: 'C4' },  { pos: 6, baseMidi: 65, name: 'C4' }],
    59: [{ pos: 4, baseMidi: 62, name: 'B3' }],
    58: [{ pos: 1, baseMidi: 58, name: 'Bb3' }, { pos: 5, baseMidi: 62, name: 'Bb3' }],
    57: [{ pos: 2, baseMidi: 58, name: 'A3' },  { pos: 6, baseMidi: 62, name: 'A3' }],
    56: [{ pos: 3, baseMidi: 58, name: 'Ab3' }], 55: [{ pos: 4, baseMidi: 58, name: 'G3' }], 54: [{ pos: 5, baseMidi: 58, name: 'Gb3' }],
    53: [{ pos: 1, baseMidi: 53, name: 'F3' },  { pos: 6, baseMidi: 58, name: 'F3' }],
    52: [{ pos: 2, baseMidi: 53, name: 'E3' }], 51: [{ pos: 3, baseMidi: 53, name: 'Eb3' }],
    50: [{ pos: 4, baseMidi: 53, name: 'D3' }], 49: [{ pos: 5, baseMidi: 53, name: 'Db3' }], 48: [{ pos: 6, baseMidi: 53, name: 'C3' }],
    47: [{ pos: 1, baseMidi: 47, name: 'Bb2' }], 46: [{ pos: 2, baseMidi: 47, name: 'A2' }], 45: [{ pos: 3, baseMidi: 47, name: 'Ab2' }],
    44: [{ pos: 4, baseMidi: 47, name: 'G2' }], 43: [{ pos: 5, baseMidi: 47, name: 'Gb2' }], 42: [{ pos: 6, baseMidi: 47, name: 'F2' }]
  },

  resolveTarget: function(rawMidi) {
    let midi = Math.round(rawMidi);
    while (midi < 42) midi += 12;
    while (midi > 65) midi -= 12;
    return { midi, pos: this.TROMBONE_MAP[midi][0].pos, baseMidi: this.TROMBONE_MAP[midi][0].baseMidi, name: this.TROMBONE_MAP[midi][0].name };
  },

  initDemoSong: function() {
    const demoMidis = [58, 58, 62, 62, 63, 63, 62, 60, 60, 58, 58, 57, 57, 53];
    this.notes = demoMidis.map((m, idx) => ({ ...this.resolveTarget(m), time: idx * 0.5 }));
    this.currentIndex = 0;
    this.cooldownFrames = 0;
  },

  processMidiFile: async function(file, onCompleteCallback) {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const validTracks = new Midi(buffer).tracks.filter(t => t.notes.length > 0).map((t) => {
        const mono = [];
        [...t.notes].sort((a, b) => a.time - b.time || b.midi - a.midi).forEach(n => {
          if (mono.length === 0 || Math.abs(n.time - mono[mono.length - 1].time) > 0.04) {
            mono.push({ ...this.resolveTarget(n.midi), time: n.time });
          }
        });
        return { notes: mono };
      }).filter(t => t.notes.length > 0);

      if (validTracks.length > 0) {
        let bestIdx = 0;
        validTracks.forEach((t, idx) => { if (t.notes.length > validTracks[bestIdx].notes.length) bestIdx = idx; });
        this.notes = validTracks[bestIdx].notes;
        this.currentIndex = 0; 
        this.cooldownFrames = 0;
        if (onCompleteCallback) onCompleteCallback(this.notes.length);
      }
    } catch (error) {
      alert("❌ 讀取 MIDI 失敗！");
    }
  },

  update: function(smoothedSlidePos, fistJustClosed, isFistActive, audioEngine) {
    if (this.cooldownFrames > 0) this.cooldownFrames--;
    let shouldTriggerSound = false;
    
    const target = this.notes[this.currentIndex];
    if (target) {
      if (Math.abs(smoothedSlidePos - target.pos) <= 0.55 && fistJustClosed && this.cooldownFrames === 0) {
        this.currentPlayingMidi = target.baseMidi; 
        audioEngine.triggerNewNote(target.baseMidi, smoothedSlidePos);
        this.currentIndex = (this.currentIndex + 1) % this.notes.length; 
        this.cooldownFrames = 10;
        shouldTriggerSound = true;
      } else if (isFistActive && audioEngine.isBlowing) {
        audioEngine.playOrGlide(this.currentPlayingMidi, smoothedSlidePos, true); 
        shouldTriggerSound = true;
      } else if (!isFistActive) {
        audioEngine.stopBaseNote(); 
        this.currentPlayingMidi = null;
      } else {
        shouldTriggerSound = audioEngine.isBlowing;
      }
    }
    return shouldTriggerSound;
  },

  getCurrentTarget: function() {
    return this.notes[this.currentIndex] || null;
  }
};