const express = require('express');
const router = express.Router();
const { getAgoraAppID} = require('./agoraController.js');

router.get('/get_agora_appID', getAgoraAppID);
module.exports = router;