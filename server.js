// 信令服务器完整代码（Node.js）
const WebSocket = require('ws');
const port = process.env.PORT || 3000;

// 创建WebSocket服务
const wss = new WebSocket.Server({ port });
console.log(`信令服务器已启动，端口：${port}`);

// 房间管理：key=房间号(配对码)，value=两个客户端的连接
const rooms = new Map();

wss.on('connection', (ws) => {
  console.log('新客户端已连接');
  let currentRoom = null;
  let currentId = null;

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      const { type, roomId, from, to, payload } = data;

      // 1. 加入房间（配对码）
      if (type === 'join') {
        currentRoom = roomId;
        currentId = from;

        // 房间不存在就创建
        if (!rooms.has(roomId)) {
          rooms.set(roomId, new Map());
        }

        const room = rooms.get(roomId);
        // 房间最多2人，防止多人进入
        if (room.size >= 2) {
          ws.send(JSON.stringify({ type: 'error', msg: '房间已满' }));
          return;
        }

        room.set(from, ws);
        console.log(`客户端${from}加入房间${roomId}，当前人数：${room.size}`);

        // 房间有2人了，通知双方可以开始连接
        if (room.size === 2) {
          room.forEach((client, id) => {
            client.send(JSON.stringify({
              type: 'room-ready',
              roomId,
              remoteId: id === from ? [...room.keys()].filter(k => k !== from)[0] : from
            }));
          });
        }
      }

      // 2. 转发WebRTC信令（核心：交换连接信息）
      if (type === 'signal' && rooms.has(roomId)) {
        const room = rooms.get(roomId);
        const targetClient = room.get(to);
        if (targetClient) {
          targetClient.send(JSON.stringify({ type: 'signal', from, payload }));
        }
      }
    } catch (err) {
      console.error('消息处理错误：', err);
    }
  });

  // 客户端断开连接，清理房间
  ws.on('close', () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      room.delete(currentId);
      console.log(`客户端${currentId}离开房间${currentRoom}`);

      // 房间没人了就删除
      if (room.size === 0) {
        rooms.delete(currentRoom);
        console.log(`房间${currentRoom}已清空删除`);
      } else {
        // 通知对方断开了
        room.forEach((client) => {
          client.send(JSON.stringify({ type: 'peer-disconnect' }));
        });
      }
    }
  });
});