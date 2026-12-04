/**
 * freeMode.js
 * 負責處理自由模式的狀態，以及左手切換泛音列的演算法
 */

const FreeMode = {
  isActive: false, // 預設為 false (闖關模式)
  baseMidi: 58,    // 預設音高 (第三泛音 Bb3)
  overtoneName: '第三泛音 (Bb3)',

  OVERTONE_MAP: {
    1: { midi: 46, name: '第一泛音 (Bb2)' },
    2: { midi: 53, name: '第二泛音 (F3)' },
    3: { midi: 58, name: '第三泛音 (Bb3)' },
    4: { midi: 62, name: '第四泛音 (D4)' }
  },

  // 切換模式開關
  toggle: function() {
    this.isActive = !this.isActive;
    return this.isActive;
  },

  // 計算伸出幾根手指 (左手專用)
  countRaisedFingers: function(handLandmarks) {
    if (!handLandmarks || handLandmarks.length < 21) return 0;
    const wrist = handLandmarks[0];
    
    // 針對食指(8)、中指(12)、無名指(16)、小指(20)進行判斷
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    let count = 0;
    
    for (let i = 0; i < 4; i++) {
      const dTip = Math.hypot(handLandmarks[tips[i]].x - wrist.x, handLandmarks[tips[i]].y - wrist.y);
      const dPip = Math.hypot(handLandmarks[pips[i]].x - wrist.x, handLandmarks[pips[i]].y - wrist.y);
      // 指尖到手腕距離大於指節到手腕距離的 1.2 倍，視為伸直
      if (dTip > dPip * 1.2) count++;
    }
    return count;
  },

  // 接收左手資料並更新泛音列
  updateFromLeftHand: function(leftHandLandmarks) {
    if (!this.isActive || !leftHandLandmarks) return;
    
    const fingers = this.countRaisedFingers(leftHandLandmarks);
    if (this.OVERTONE_MAP[fingers]) {
      this.baseMidi = this.OVERTONE_MAP[fingers].midi;
      this.overtoneName = this.OVERTONE_MAP[fingers].name;
    }
  }
};