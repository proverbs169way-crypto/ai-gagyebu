// Vercel에서 실행되는 입구입니다. PC에서는 쓰지 않습니다.
process.env.GAGYEBU_HOSTED = '1';
module.exports = require('../server.js');
