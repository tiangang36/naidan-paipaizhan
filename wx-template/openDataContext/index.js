// 微信小游戏开放数据域 - 好友关卡排行榜骨架
// 仅在微信小游戏环境下运行，主域通过 wx.getOpenDataContext().postMessage(...) 驱动

const sharedCanvas = typeof wx !== 'undefined' && wx.getSharedCanvas ? wx.getSharedCanvas() : null;
const ctx = sharedCanvas ? sharedCanvas.getContext('2d') : null;

let cachedFriends = [];

function drawLeaderboard() {
  if (!ctx || !sharedCanvas) return;
  const w = sharedCanvas.width;
  const h = sharedCanvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#fff9f2';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#4a3728';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('奶蛋排排站好友榜', w / 2, 34);

  const list = cachedFriends.slice(0, 8);
  if (list.length === 0) {
    ctx.fillStyle = '#8d7b6d';
    ctx.font = '15px sans-serif';
    ctx.fillText('邀请微信好友一起来玩吧！', w / 2, h / 2);
    return;
  }

  list.forEach((item, idx) => {
    const y = 64 + idx * 52;
    ctx.fillStyle = idx < 3 ? '#fff0d6' : '#ffffff';
    ctx.fillRect(16, y, w - 32, 44);

    ctx.fillStyle = '#ff7b54';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`#${idx + 1}`, 28, y + 27);

    ctx.fillStyle = '#3b2b20';
    ctx.font = '15px sans-serif';
    ctx.fillText(String(item.nickname || '神秘奶蛋').slice(0, 10), 70, y + 27);

    ctx.fillStyle = '#e65c4f';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`第 ${item.score} 关`, w - 28, y + 27);
  });
}

function fetchFriends() {
  if (typeof wx === 'undefined' || !wx.getFriendCloudStorage) {
    drawLeaderboard();
    return;
  }
  wx.getFriendCloudStorage({
    keyList: ['level'],
    success(res) {
      const items = (res.data || []).map((user) => {
        const kv = (user.KVDataList || []).find((k) => k.key === 'level');
        const score = kv ? Number(kv.value || 1) : 1;
        return {
          nickname: user.nickname,
          avatarUrl: user.avatarUrl,
          score: Number.isFinite(score) ? score : 1,
        };
      });
      items.sort((a, b) => b.score - a.score);
      cachedFriends = items;
      drawLeaderboard();
    },
    fail() {
      drawLeaderboard();
    },
  });
}

if (typeof wx !== 'undefined' && wx.onMessage) {
  wx.onMessage((msg) => {
    if (msg && msg.type === 'showLeaderboard') {
      fetchFriends();
    }
  });
}
