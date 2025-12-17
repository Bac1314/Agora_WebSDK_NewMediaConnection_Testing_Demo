const getAgoraAppID = (req, res) => {
  try {
    const appId = process.env.AGORA_APP_ID;
    
    if (!appId) {
      return res.status(500).json({ error: 'Agora App ID not configured' });
    }
    
    res.json({ appId });
  } catch (error) {
    console.error('Get App ID error:', error);
    res.status(500).json({ error: 'Failed to get App ID' });
  }
};

module.exports = {
  getAgoraAppID
};