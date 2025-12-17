/**
 * Agora SDK 4.24.2 Testing Demo
 * Focus: Testing media reconnection strategy and peerconnection-state-change events
 */

// ================================
// GLOBAL VARIABLES
// ================================
var client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
var localTracks = {
  videoTrack: null,
  audioTrack: null
};
var remoteUsers = {};
var options = {
  appid: null,
  channel: null,
  uid: null,
  token: null
};

// Global connection state
var connectionState = {
  isUsingProxy: false,
  signalingState: "DISCONNECTED",
  mediaState: "disconnected"
};

// ================================
// CORE AGORA FUNCTIONS
// ================================
function registerEventListeners() {
  client.on("connection-state-change", handleConnectionStateChange);
  client.on("peerconnection-state-change", handlePeerConnectionStateChange);
  client.on("network-quality", handleNetworkQuality);
  client.on("is-using-cloud-proxy", handleCloudProxy);
  client.on("exception", handleException);
  client.on("user-published", handleUserPublished);
  client.on("user-unpublished", handleUserUnpublished);
}

async function subscribe(user, mediaType) {
  const uid = user.uid;
  await client.subscribe(user, mediaType);
  console.log("subscribe success");
  
  if (mediaType === 'video') {
    const player = $(`
      <div id="player-wrapper-${uid}" class="remote-video-wrapper">
        <div id="player-${uid}" class="video-player remote-player"></div>
        <div class="player-info">
          <p class="player-label">User ${uid}</p>
          <div class="remote-quality-indicator" id="quality-${uid}">
            <div class="quality-bars">
              <div class="bar"></div>
              <div class="bar"></div>
              <div class="bar"></div>
            </div>
            <span class="quality-text">Connecting...</span>
          </div>
        </div>
      </div>
    `);
    $("#remote-playerlist").append(player);
    user.videoTrack.play(`player-${uid}`);
    updateParticipantCount();
  }
  if (mediaType === 'audio') {
    user.audioTrack.play();
  }
}

async function join() {
  // Initialize connection status
  updateSignalingStatus("CONNECTING");
  updateMediaConnectionStatus("connecting");
  logEvent("Starting join process - Testing Agora SDK 4.24.2 with peerconnection-state-change events", 'info');

  // Register all event listeners
  registerEventListeners();

  // Join channel and create local tracks concurrently
  [options.uid, localTracks.audioTrack, localTracks.videoTrack] = await Promise.all([
    client.join(options.appid, options.channel, options.token || null),
    AgoraRTC.createMicrophoneAudioTrack(),
    AgoraRTC.createCameraVideoTrack()
  ]);
  
  // Play local video track
  localTracks.videoTrack.play("local-player");
  $("#local-player-name").text("You");

  // Publish local tracks to channel - CRITICAL for testing media P2P
  logEvent("📡 Publishing local media tracks...", 'info');
  await client.publish(Object.values(localTracks));
  logEvent("✅ Local tracks published - Now waiting for peerconnection-state-change events", 'success');
  
  updateParticipantCount();
  
  logEvent(`🎉 Join completed! Channel: ${options.channel}, UID: ${options.uid}`, 'success');
  logEvent("🔍 Now monitoring: connection-state-change, peerconnection-state-change, and is-using-cloud-proxy", 'info');
}

async function leave() {
  // Clean up local tracks
  for (trackName in localTracks) {
    const track = localTracks[trackName];
    if (track) {
      track.stop();
      track.close();
      localTracks[trackName] = undefined;
    }
  }

  // Clean up remote users and UI
  remoteUsers = {};
  $("#remote-playerlist").html("");

  // Leave the channel
  await client.leave();

  $("#local-player-name").text("");
  $("#join").attr("disabled", false);
  console.log("client leaves channel success");
}

// ================================
// EVENT LISTENERS & INITIALIZATION
// ================================

// Auto join channel with URL params
$(() => {
  // Initialize connection status indicators
  updateProxyStatus(false);
  
  const urlParams = new URL(location.href).searchParams;
  const channelFromUrl = urlParams.get("channel");
  if (channelFromUrl) {
    options.channel = channelFromUrl;
    $("#channel").val(options.channel);
    $("#join-form").submit();
  }
});

// Join form submission
$("#join-form").submit(async function (e) {
  e.preventDefault();
  const $joinButton = $("#join");
  const originalText = $joinButton.html();
  
  $joinButton.attr("disabled", true).html('<span>Joining...</span>');
  
  try {
    // Fetch App ID from backend if not already loaded
    if (!options.appid) {
      options.appid = await fetchAppId();
    }
    options.channel = $("#channel").val();
    await join();
    showVideoPage();
  } catch (error) {
    console.error(error);
    alert("Error joining channel: " + error.message);
    $joinButton.attr("disabled", false).html(originalText);
  }
});

// Leave button click
$("#leave").click(async function () {
  try {
    await leave();
    showLandingPage();
  } catch (error) {
    console.error("Error leaving channel:", error);
  }
});


// ================================
// AGORA EVENT HANDLERS
// ================================
function handleConnectionStateChange(curState, revState, reason) {
  logEvent(`Signaling state: ${revState} -> ${curState} ${reason ? `(${reason})` : ''}`, 'info');
  updateSignalingStatus(curState, reason);
  
  // Handle specific enterprise network scenarios
  if (curState === "DISCONNECTED" && reason !== "LEAVE") {
    logEvent("⚠️ Enterprise Network Issue: Signaling disconnected but not by user choice", 'warning');
    setTimeout(() => {
      if (client.connectionState === "DISCONNECTED") {
        logEvent("🔄 Attempting automatic reconnection...", 'info');
        updateSignalingStatus("RECONNECTING");
      }
    }, 3000);
  }
}

function handlePeerConnectionStateChange(curState, prevState) {
  logEvent(`MediaConnection/PeerConnection: ${prevState} -> ${curState}`, 'info');
  updateMediaConnectionStatus(curState);
  
  // This tracks the LOCAL peer connection state - critical for enterprise networks
  switch(curState) {
    case "connecting":
      logEvent(`MediaConnection/PeerConnection establishing...`, 'info');
      break;
    case "connected":
      logEvent(`MediaConnection/PeerConnection ESTABLISHED - Media can flow from this client!`, 'success');
      break;
    case "disconnected":
      logEvent(`MediaConnection/PeerConnection DISCONNECTED - Media flow interrupted`, 'error');
      break;
    case "failed":
      logEvent(`MediaConnection/PeerConnection FAILED - Check network/firewall settings`, 'error');
      break;
    case "closed":
      logEvent(`MediaConnection/PeerConnection CLOSED`, 'info');
      break;
    case "new":
      logEvent(`MediaConnection/PeerConnection created`, 'info');
      break;
    default:
      logEvent(`MediaConnection/PeerConnection state: ${curState}`, 'info');
  }
}

function handleNetworkQuality(stats) {
  // Update local user network quality
  updateNetworkQuality(stats.uplinkNetworkQuality, stats.downlinkNetworkQuality);
  
  // Update remote users network quality
  Object.keys(stats.remoteNetworkQualities).forEach(uid => {
    const remoteStats = stats.remoteNetworkQualities[uid];
    updateRemoteNetworkQuality(uid, remoteStats.uplinkNetworkQuality, remoteStats.downlinkNetworkQuality);
  });
  
  // Log detailed network stats for debugging
  console.log("Network Quality Stats:", {
    uplink: stats.uplinkNetworkQuality,
    downlink: stats.downlinkNetworkQuality,
    delay: stats.delay,
    uplinkJitter: stats.uplinkJitter,
    downlinkJitter: stats.downlinkJitter,
    remoteUsers: Object.keys(stats.remoteNetworkQualities).length
  });
}

function handleCloudProxy(isUsingProxy) {
  connectionState.isUsingProxy = isUsingProxy;
  updateProxyStatus(isUsingProxy);
  
  if (isUsingProxy) {
    logEvent("🌐 CLOUD PROXY ACTIVE - Using media reconnection strategy for restricted networks", 'warning');
    logEvent("📊 This indicates the new 4.24.x media reconnection strategy is working", 'info');
  } else {
    logEvent("🔗 Direct P2P connection - No cloud proxy needed", 'success');
  }
}

function handleException(evt) {
  logEvent(`❌ Exception: ${evt.code} - ${evt.msg}`, 'error');
  
  // Enterprise-specific error mapping
  const enterpriseErrors = {
    "DEVICE_AUTO_TEST_FAILED": "Media device test failed - Check permissions",
    "WEB_SECURITY_RESTRICT": "Browser security restrictions - Check enterprise proxy/firewall", 
    "MEDIA_OPTION_INVALID": "Invalid media settings - Check device availability",
    "PERMISSION_DENIED": "Media permission denied - Check browser/OS permissions",
    "NETWORK_ERROR": "Network connectivity issue - May need cloud proxy fallback",
    "NETWORK_TIMEOUT": "Network timeout - Check enterprise firewall settings"
  };
  
  const userMessage = enterpriseErrors[evt.code] || `Connection error: ${evt.msg}`;
  logEvent(`🔍 Diagnosis: ${userMessage}`, 'warning');
  
  // // If media connection fails, this could indicate the need for proxy fallback
  // if (evt.code === "NETWORK_ERROR" || evt.code === "NETWORK_TIMEOUT") {
  //   updateMediaConnectionStatus("failed");
  //   logEvent("⚠️ Media connection issue - Monitoring for cloud proxy fallback", 'warning');
  // }
}

function handleUserPublished(user, mediaType) {
  const id = user.uid;
  remoteUsers[id] = user;
  subscribe(user, mediaType);
  logEvent(`👤 Remote user ${user.uid} published ${mediaType}`, 'info');
}

function handleUserUnpublished(user) {
  const id = user.uid;
  delete remoteUsers[id];
  $(`#player-wrapper-${id}`).remove();
  updateParticipantCount();
  logEvent(`👤 Remote user ${user.uid} unpublished`, 'info');
}



// ================================
// UTILITY FUNCTIONS
// ================================
function logEvent(message, type = 'info') {
  const timestamp = new Date().toTimeString().split(' ')[0];
  const $logContent = $("#log-content");
  
  // Only update UI if log content element exists
  if ($logContent.length > 0) {
    const logEntry = $(`<div class="log-entry ${type}">[${timestamp}] ${message}</div>`);
    
    $logContent.append(logEntry);
    $logContent.scrollTop($logContent[0].scrollHeight);
    
    // Keep only last 20 entries
    const entries = $logContent.find('.log-entry');
    if (entries.length > 20) {
      entries.first().remove();
    }
  }
  
  console.log(`[Agora 4.24.2 Event] ${message}`);
}

async function fetchAppId() {
  try {
    const response = await fetch('/api/agora/get_agora_appID');
    if (!response.ok) {
      throw new Error('Failed to fetch App ID');
    }
    const data = await response.json();
    return data.appId;
  } catch (error) {
    console.error('Error fetching App ID:', error);
    throw error;
  }
}

// ================================
// UI UPDATE FUNCTIONS
// ================================
function updateSignalingStatus(state, reason = "") {
  connectionState.signalingState = state;

  // Update global indicator
  const $globalIndicator = $("#signaling-indicator-global");
  const $globalStatusDot = $globalIndicator.find(".status-dot-global");
  const $globalStatusText = $("#signaling-text-global");
  
  // $statusDot.removeClass("connecting connected disconnected reconnecting");
  $globalStatusDot.removeClass("connecting connected disconnected reconnecting");
  
  let statusMessage = state;
  switch(state) {
    case "CONNECTING":
      $globalStatusDot.addClass("connecting");
      logEvent("Signaling connection: CONNECTING", 'info');
      break;
    case "CONNECTED":
      $globalStatusDot.addClass("connected");
      logEvent("Signaling connection: CONNECTED - Channel joined successfully", 'success');
      break;
    case "RECONNECTING":
      $globalStatusDot.addClass("reconnecting");
      logEvent("Signaling connection: RECONNECTING", 'warning');
      break;
    case "DISCONNECTED":
      $globalStatusDot.addClass("disconnected");
      const reasonText = reason ? ` (${reason})` : "";
      logEvent(`Signaling connection: DISCONNECTED - ${(reason)}`, reason === "LEAVE" ? 'info' : 'error');
      statusMessage = reason === "LEAVE" ? "Not connected" : "DISCONNECTED";
      break;
    default:
      $globalStatusDot.addClass("connecting");
      logEvent(`Signaling connection: Unknown state ${state}`, 'warning');
  }
  
  $globalStatusText.text(statusMessage.toUpperCase());
}

function updateMediaConnectionStatus(state) {
  connectionState.mediaState = state;
  
  // Update global indicator
  const $globalIndicator = $("#media-indicator-global");
  const $globalStatusDot = $globalIndicator.find(".status-dot-global");
  const $globalStatusText = $("#media-text-global");
  
  $globalStatusDot.removeClass("connecting connected disconnected reconnecting");
  
  let statusMessage = state;
  switch(state) {
    case "connecting":
      $globalStatusDot.addClass("connecting");
      break;
    case "connected":
      $globalStatusDot.addClass("connected");
      break;
    case "disconnected":
      $globalStatusDot.addClass("disconnected");
      break;
    case "failed":
      $globalStatusDot.addClass("disconnected");
      break;
    case "new":
      $globalStatusDot.addClass("connecting");
      break;
    case "closed":
      $globalStatusDot.addClass("disconnected");
      break;
    default:
      statusMessage = state;
  }
  
  // $statusText.text(statusMessage.toUpperCase());
  $globalStatusText.text(statusMessage.toUpperCase());
}

function updateProxyStatus(isUsingProxy) {
  const $globalIndicator = $("#proxy-indicator-global");
  const $globalStatusDot = $globalIndicator.find(".status-dot-global");
  const $globalStatusText = $("#proxy-text-global");
  
  $globalStatusDot.removeClass("connecting connected disconnected reconnecting");
  
  if (isUsingProxy) {
    $globalStatusDot.addClass("connected");
    $globalStatusText.text("True");
  } else {
    $globalStatusDot.addClass("disconnected");
    $globalStatusText.text("False");
  }
}

function updateNetworkQuality(uplinkQuality, downlinkQuality) {
  const $indicator = $("#network-quality");
  const $qualityText = $indicator.find(".quality-text");
  
  $indicator.removeClass("excellent good fair poor");
  const quality = Math.max(uplinkQuality, downlinkQuality);
  
  switch(quality) {
    case 1:
      $indicator.addClass("excellent");
      $qualityText.text("Excellent");
      break;
    case 2:
      $indicator.addClass("good");
      $qualityText.text("Good");
      break;
    case 3:
      $indicator.addClass("fair");
      $qualityText.text("Fair");
      break;
    case 4:
    case 5:
      $indicator.addClass("poor");
      $qualityText.text("Poor");
      break;
    case 6:
      $indicator.addClass("poor");
      $qualityText.text("Network down");
      break;
    default:
      $qualityText.text("Unknown");
  }
}

function updateRemoteNetworkQuality(uid, uplinkQuality, downlinkQuality) {
  const $indicator = $(`#quality-${uid}`);
  if (!$indicator.length) return;
  
  const $qualityText = $indicator.find(".quality-text");
  $indicator.removeClass("excellent good fair poor");
  const quality = Math.max(uplinkQuality, downlinkQuality);
  
  switch(quality) {
    case 1:
      $indicator.addClass("excellent");
      $qualityText.text("Excellent");
      break;
    case 2:
      $indicator.addClass("good");
      $qualityText.text("Good");
      break;
    case 3:
      $indicator.addClass("fair");
      $qualityText.text("Fair");
      break;
    case 4:
    case 5:
      $indicator.addClass("poor");
      $qualityText.text("Poor");
      break;
    case 6:
      $indicator.addClass("poor");
      $qualityText.text("Down");
      break;
    default:
      $qualityText.text("Unknown");
  }
}

function updateParticipantCount() {
  const count = Object.keys(remoteUsers).length + 1;
  $(".participants-count").text(`${count} participant${count !== 1 ? 's' : ''} connected`);
}

function showVideoPage() {
  $("#landing-page").hide();
  $("#video-page").show().addClass("page-transition");
  $("#channel-name").text(options.channel);
  updateParticipantCount();
}

function showLandingPage() {
  $("#video-page").hide();
  $("#landing-page").show();
  $("#channel").val("");
  
  // Reset global connection state
  connectionState.isUsingProxy = false;
  connectionState.signalingState = "DISCONNECTED";
  connectionState.mediaState = "disconnected";
  
  // Reset all connection status for new test
  updateSignalingStatus("DISCONNECTED", "LEAVE");
  updateMediaConnectionStatus("disconnected");
  updateNetworkQuality(0, "Disconnected");
  updateProxyStatus(false);
  
  // Clear event log for new session (if exists)
  const $logContent = $("#log-content");
  if ($logContent.length > 0) {
    $logContent.empty();
  }
  logEvent("Session ended - Ready for new 4.24.2 test", 'info');
}
