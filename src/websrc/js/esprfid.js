var version = "";

var websock = null;
var wsUri = "ws://" + window.location.host + "/ws";
var utcSeconds;
var data = [];
var ft;
var ajaxobj;

var maxNumRelays=4;
var numRelays=1;

var theCurrentLogFile ="";

var config = {
    "command": "configfile",
    "network": {
        "bssid": "",
        "ssid": "esp-rfid",
        "wmode": 1,
        "hide": 0,
        "pswd": "",
        "offtime": 0,
        "dhcp": 1,
        "ip": "",
        "subnet": "",
        "gateway": "",
        "dns": "",
        "apip": "192.168.4.1",
        "apsubnet": "255.255.255.0",
        "fallbackmode": 0
    },
    "hardware": {
        "readertype": 1,
        "wgd0pin": 4,
        "wgd1pin": 5,
        "rdm6300pin": 4,
        "sspin": 0,
        "rfidgain": 32,
        "wifipin": 255,
        "rtype": 1,
        "ltype": 0,
        "rpin": 4,
        "rtime": 400,
        "doorname": "Door",
        "beeperpin" : 255,
        "ledwaitingpin" : 255,
        "openlockpin": 255,
        "doorbellpin": 255,
        "accessdeniedpin": 255,
        "accessgrantedpin": 255,
        "useridstoragemode": "hexadecimal",
        "requirepincodeafterrfid": 1,
        "allowpincodeonly": 0,
        "removeparitybits": 1,
        "doorstatpin": 255,
        "maxOpenDoorTime": 0
    },
    "general": {
        "hostnm": "esp-rfid",
        "restart": 0,
        "pswd": "admin",
        "openinghours": [
          "111111111111111111111111",
          "111111111111111111111111",
          "111111111111111111111111",
          "111111111111111111111111",
          "111111111111111111111111",
          "111111111111111111111111",
          "111111111111111111111111",
        ],
        "openinghoursCourier": "ffffffffffffffffffffffffffffffffffffffffff",
        "openinghoursResident": "ffffffffffffffffffffffffffffffffffffffffff"
    },
    "mqtt": {
        "enabled": 0,
        "host": "",
        "port": 1883,
        "topic": "",
        "autotopic": 0,
        "user": "",
        "pswd": "",
        "syncrate": 180,
        "mqttlog": 0
    },
    "ntp": {
        "server": "gateway",
        "interval": 30,
        "requireconfirm": false,
        "tzinfo": ""
    }
};

var page = 1;
var haspages;
var logdata;
var recordstorestore = 0;
var slot = 0;
var completed = false;
var file = {};
var backupstarted = false;
var restorestarted = false;
var gotInitialData = false;
var wsConnectionPresent = false;

var esprfidcontent;
var websocketMessagesToRetry = [];

function sendWebsocket(msg) {
  websock.send(msg);
}

function sendWebsocketWithRetry(msg) {
  websock.send(msg);
  websocketMessagesToRetry.push({
    message: msg,
    timestamp: Date.now()
  });
  scheduleWebsocketRetry();
}

// One retry timer at a time: every send and every retry used to start its own timer chain, so the
// timers piled up and the page re-sent requests to a struggling device over and over.
var websocketRetryTimer = null;
function scheduleWebsocketRetry() {
  if (websocketRetryTimer === null) {
    websocketRetryTimer = setTimeout(retrySendWebsocket, 10000);
  }
}

function retrySendWebsocket() {
  websocketRetryTimer = null;
  if(websocketMessagesToRetry.length > 0) {
    var now = Date.now();
    var oldestMessage = websocketMessagesToRetry[0];
    if(now - oldestMessage.timestamp > 10000) {
      sendWebsocketWithRetry(oldestMessage.message);
      websocketMessagesToRetry.shift();
    }
    scheduleWebsocketRetry();
  }
}

// The device sends its own local time string, so this never depends on the browser time zone.
var deviceTimeInfo = null;
function deviceTime() {
  var el = document.getElementById("device-time");
  if (!el) return;
  if (!deviceTimeInfo) { el.textContent = "Loading..."; return; }
  el.textContent = deviceTimeInfo.local + " " + deviceTimeInfo.tz;
  if (deviceTimeInfo.restored) {
    el.textContent += " (kept from before the restart, waiting for NTP to confirm; Courier and Resident stay closed until then)";
  } else if (!deviceTimeInfo.synced) {
    el.textContent += " (clock not set yet: waiting for NTP, or use Sync Browser Time)";
  }
}
// Date and time under the version number in the sidebar. The device sends its local time every minute;
// in between the page counts seconds itself, so it never depends on the browser's own time zone.
var sidebarClock = null;
function updateSidebarClock(obj) {
  var m = /(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(obj.local || "");
  if (!m) return;
  var localAsUtc = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
  sidebarClock = { epoch: obj.epoch, offset: localAsUtc - obj.epoch, at: Date.now(), tz: obj.tz || "", synced: obj.synced, restored: obj.restored };
  renderSidebarClock();
}
function renderSidebarClock() {
  var el = document.getElementById("maintime");
  if (!el || !sidebarClock) return;
  var secs = sidebarClock.epoch + Math.floor((Date.now() - sidebarClock.at) / 1000) + sidebarClock.offset;
  var iso = new Date(secs * 1000).toISOString();
  el.textContent = iso.slice(0, 10) + " " + iso.slice(11, 19) + " " + sidebarClock.tz + (sidebarClock.synced ? (sidebarClock.restored ? " (unconfirmed)" : "") : " (not set)");
}
setInterval(renderSidebarClock, 1000);
setInterval(function() {
  if (websock && websock.readyState === 1) sendWebsocket("{\"command\":\"gettime\"}");
}, 60000);

// keep the displayed time fresh while the Time page is open
setInterval(function() {
  if (document.getElementById("device-time") && $("#ntpcontent").is(":visible")) {
    sendWebsocket("{\"command\":\"gettime\"}");
  }
}, 5000);

function syncBrowserTime() {
  var d = new Date();
  var timestamp = Math.floor((d.getTime() / 1000));
  var datatosend = {};
  datatosend.command = "settime";
  datatosend.epoch = timestamp;
  sendWebsocket(JSON.stringify(datatosend));
  $("#ntp").click();
}

function handleReader() {
  var rType = parseInt(document.getElementById("readertype").value);
  if (rType === 0) {
    document.getElementById("wiegandForm").style.display = "none";
    document.getElementById("mfrc522Form").style.display = "block";
    document.getElementById("rc522gain").style.display = "block";
    document.getElementById("rdm6300").style.display = "none";
  } else if (rType === 1) {
    document.getElementById("wiegandForm").style.display = "block";
    document.getElementById("mfrc522Form").style.display = "none";
    document.getElementById("rdm6300").style.display = "none";
  } else if (rType === 2) {
    document.getElementById("wiegandForm").style.display = "none";
    document.getElementById("mfrc522Form").style.display = "block";
    document.getElementById("rc522gain").style.display = "none";
    document.getElementById("rdm6300").style.display = "none";
  } else if (rType === 3) {
    document.getElementById("wiegandForm").style.display = "none";
    document.getElementById("mfrc522Form").style.display = "none";
    document.getElementById("rc522gain").style.display = "none";
    document.getElementById("rdm6300").style.display = "block";
  } else if (rType === 4) {
    document.getElementById("wiegandForm").style.display = "none";
    document.getElementById("mfrc522Form").style.display = "block";
    document.getElementById("rc522gain").style.display = "none";
    document.getElementById("rdm6300").style.display = "block";
  } else if (rType === 5) {
    document.getElementById("wiegandForm").style.display = "block";
    document.getElementById("mfrc522Form").style.display = "none";
    document.getElementById("rc522gain").style.display = "none";
    document.getElementById("rdm6300").style.display = "block";
  } else if (rType === 6) {
    document.getElementById("wiegandForm").style.display = "none";
    document.getElementById("mfrc522Form").style.display = "block";
    document.getElementById("rc522gain").style.display = "none";
    document.getElementById("rdm6300").style.display = "block";
  }
}

function handleLock(xnum) {
  var xstr="";
  if (xnum>1) {xstr="" + xnum}
  var lType = parseInt(document.getElementById("lockType"+xstr).value);
  if (lType === 0) {
    document.getElementById("activateTimeForm"+xstr).style.display = "block";
  } else if (lType === 1) {
    document.getElementById("activateTimeForm"+xstr).style.display = "none";
  }
}

function listhardware() {
  document.getElementById("lockType").value = config.hardware.ltype;
  document.getElementById("typerly").value = config.hardware.rtype;
  document.getElementById("delay").value = config.hardware.rtime;
  document.getElementById("wifipin").value = config.hardware.wifipin;
  document.getElementById("doorstatpin").value = config.hardware.doorstatpin;
  document.getElementById("maxOpenDoorTime").value = config.hardware.maxOpenDoorTime;
  document.getElementById("doorbellpin").value = config.hardware.doorbellpin;
  document.getElementById("openlockpin").value = config.hardware.openlockpin;
  document.getElementById("accessdeniedpin").value = config.hardware.accessdeniedpin;
  document.getElementById("accessgrantedpin").value = config.hardware.accessgrantedpin;
  document.getElementById("useridstoragemode").value = config.hardware.useridstoragemode;
  document.getElementById("requirepincodeafterrfid").checked = config.hardware.requirepincodeafterrfid;
  document.getElementById("allowpincodeonly").checked = config.hardware.allowpincodeonly;
  document.getElementById("removeparitybits").checked = config.hardware.removeparitybits;
  document.getElementById("ledwaitingpin").value = config.hardware.ledwaitingpin;
  document.getElementById("beeperpin").value = config.hardware.beeperpin;
  document.getElementById("readertype").value = config.hardware.readertype;
  document.getElementById("wg0pin").value = config.hardware.wgd0pin;
  document.getElementById("wg1pin").value = config.hardware.wgd1pin;
  document.getElementById("rdm6300pin").value = config.hardware.rdm6300pin;
  document.getElementById("gpioss").value = config.hardware.sspin;
  document.getElementById("gain").value = config.hardware.rfidgain;
  document.getElementById("gpiorly").value = config.hardware.rpin;
  document.getElementById("doorname").value = config.hardware.doorname || "";
  document.getElementById("numrlys").value = numRelays;
  updateRelayForm();
  updateUserModalForm();

  for (var i = 2; i<=numRelays; i++) {
    document.getElementById("gpiorly"+i).value = config.hardware["relay"+i].rpin;
    document.getElementById("lockType"+i).value = config.hardware["relay"+i].ltype;
    document.getElementById("typerly"+i).value = config.hardware["relay"+i].rtype;
    document.getElementById("delay"+i).value = config.hardware["relay"+i].rtime;
    document.getElementById("doorname"+i).value = config.hardware["relay"+i].doorname || "";
  }
  handleReader();
  handleLock();
}

function listlog() {
  getLogs("latest");
}

function listntp() {
  sendWebsocket("{\"command\":\"gettime\"}");

  var ntpSel = document.getElementById("ntpserver");
  if (!Array.prototype.some.call(ntpSel.options, function(o) { return o.value === config.ntp.server; })) {
    var extra = document.createElement("option"); // a server set before this list existed: keep it
    extra.value = extra.textContent = config.ntp.server;
    ntpSel.appendChild(extra);
  }
  ntpSel.value = config.ntp.server;
  document.getElementById("ntprequireconfirm").checked = !!config.ntp.requireconfirm;
  document.getElementById("intervals").value = config.ntp.interval;
  document.getElementById("DropDownTimezone").value = config.ntp.tzinfo;
  deviceTime();
}

function revcommit() {
  document.getElementById("jsonholder").innerText = JSON.stringify(config, null, 2);
  $("#revcommit").modal("show");
}

function uncommited() {
  $("#commit").fadeOut(200, function() {
    $(this).css("background", "gold").fadeIn(1000);
  });
  document.getElementById("commit").innerHTML = "<h6>You have uncommited changes, please click here to review and commit.</h6>";
  $("#commit").click(function() {
    revcommit();
    return false;
  });
}

function savehardware() {
  config.hardware.readertype = parseInt(document.getElementById("readertype").value);
  config.hardware.wgd0pin = parseInt(document.getElementById("wg0pin").value);
  config.hardware.wgd1pin = parseInt(document.getElementById("wg1pin").value);
  config.hardware.rdm6300pin = parseInt(document.getElementById("rdm6300pin").value);
  config.hardware.useridstoragemode = document.getElementById("useridstoragemode").value;
  config.hardware.requirepincodeafterrfid = document.getElementById("requirepincodeafterrfid").checked;
  config.hardware.allowpincodeonly = document.getElementById("allowpincodeonly").checked;
  config.hardware.removeparitybits = document.getElementById("removeparitybits").checked;
  config.hardware.sspin = parseInt(document.getElementById("gpioss").value);
  config.hardware.rfidgain = parseInt(document.getElementById("gain").value);
  config.hardware.rtype = parseInt(document.getElementById("typerly").value);
  config.hardware.ltype = parseInt(document.getElementById("lockType").value);
  config.hardware.rpin = parseInt(document.getElementById("gpiorly").value);
  config.hardware.rtime = parseInt(document.getElementById("delay").value);
  config.hardware.wifipin = parseInt(document.getElementById("wifipin").value);
  config.hardware.doorstatpin = parseInt(document.getElementById("doorstatpin").value);
  config.hardware.maxOpenDoorTime = parseInt(document.getElementById("maxOpenDoorTime").value);
  config.hardware.doorbellpin = parseInt(document.getElementById("doorbellpin").value);
  config.hardware.openlockpin = parseInt(document.getElementById("openlockpin").value);
  config.hardware.accessdeniedpin = parseInt(document.getElementById("accessdeniedpin").value);
  config.hardware.accessgrantedpin = parseInt(document.getElementById("accessgrantedpin").value);
  config.hardware.beeperpin = parseInt(document.getElementById("beeperpin").value);
  config.hardware.ledwaitingpin = parseInt(document.getElementById("ledwaitingpin").value);
  config.hardware.doorname = document.getElementById("doorname").value;
  config.hardware["numrelays"] = numRelays; 

  for (var i = 2; i<=numRelays; i++)
  {
    config.hardware["relay"+i].rpin = document.getElementById("gpiorly"+i).value;
    config.hardware["relay"+i].ltype = document.getElementById("lockType"+i).value;
    config.hardware["relay"+i].rtype = document.getElementById("typerly"+i).value;
    config.hardware["relay"+i].rtime = document.getElementById("delay"+i).value;
    config.hardware["relay"+i].doorname = document.getElementById("doorname"+i).value;
  }  
  uncommited();
}

function saventp() {
  config.ntp.requireconfirm = document.getElementById("ntprequireconfirm").checked;
  config.ntp.server = document.getElementById("ntpserver").value;
  config.ntp.interval = parseInt(document.getElementById("intervals").value);
  config.ntp.tzinfo = document.getElementById("DropDownTimezone").value;

  uncommited();
}

// Role names and numbers: one place so the user table, editor, filter and log all agree.
var ACC_TYPES = [[1, "Always"], [2, "Courier"], [3, "Resident"], [99, "Admin"], [0, "Disabled"]];

function accTypeName(code) {
  for (var i = 0; i < ACC_TYPES.length; i++) if (ACC_TYPES[i][0] === code) return ACC_TYPES[i][1];
  return code === 98 ? "Unknown" : code;
}

function accTypeCode(name) {
  for (var i = 0; i < ACC_TYPES.length; i++) if (ACC_TYPES[i][1] === name) return ACC_TYPES[i][0];
}

// Opening hours per role. "always" keeps the original format (7 strings of 24 flags); courier and
// resident are stored as one string of 7 x 6 hex digits so the whole config stays small.
var ALL_OPEN = "111111111111111111111111";
var ohSchedules = null;
var ohRole = "always";

function ohFromHex(text) {
  var days = [];
  for (var d = 0; d < 7; d++) {
    var v = text && text.length == 42 ? parseInt(text.substr(d * 6, 6), 16) : 0xFFFFFF;
    var bits = "";
    for (var h = 0; h < 24; h++) bits += (v >> h) & 1;
    days.push(bits);
  }
  return days;
}

function ohToHex(days) {
  return days.map(function(bits) {
    var v = 0;
    for (var h = 0; h < 24; h++) if (bits[h] == "1") v |= 1 << h;
    return ("00000" + v.toString(16)).slice(-6);
  }).join("");
}

function ohLoadSchedules() {
  var always = [];
  for (var d = 0; d < 7; d++) {
    var saved = config.general.openinghours && config.general.openinghours[d];
    always.push(saved && saved.length == 24 ? saved : ALL_OPEN);
  }
  ohSchedules = { always: always, courier: ohFromHex(config.general.openinghoursCourier), resident: ohFromHex(config.general.openinghoursResident) };
  ohRole = "always";
  document.getElementById("ohrole").value = "always";
}

function ohSelectRole(role) {
  ohSchedules[ohRole] = extractOpeningHours();
  ohRole = role;
  populateOpeningHours();
}

function extractOpeningHours() {
  var rows = Array.from(document.querySelectorAll("#openinghours tr.oh-row"));
  return rows.map(function(row) {
    return Array.from(row.querySelectorAll(".oh-cell")).map(function(c) {
      return c.classList.contains("on") ? "1" : "0";
    }).join("");
  });
}

function savegeneral() {
  var a = document.getElementById("adminpwd").value;
  if (a === null || a === "") {
    alert("Administrator Password cannot be empty");
    return;
  }
  config.general.pswd = a;
  config.general.hostnm = document.getElementById("hostname").value;
  if(document.getElementById("autorestart").value == "custom") {
    config.general.restart = parseInt(document.getElementById("autorestart-custom").value);
  } else {
    config.general.restart = parseInt(document.getElementById("autorestart").value);
  }
  config.general.logdays = Math.max(0, parseInt(document.getElementById("logdays").value) || 0);
  config.general.logmaxkb = Math.max(0, parseInt(document.getElementById("logmaxkb").value) || 0);
  ohSchedules[ohRole] = extractOpeningHours();
  config.general.openinghours = ohSchedules.always;
  config.general.openinghoursCourier = ohToHex(ohSchedules.courier);
  config.general.openinghoursResident = ohToHex(ohSchedules.resident);
  uncommited();
}

function savemqtt() {
    config.mqtt.enabled = 0;
    if (parseInt($("input[name=\"mqttEnabled\"]:checked").val()) === 1) {
        config.mqtt.enabled = 1;
    }
    else{
      config.mqtt.enabled = 0;
    } 
    config.mqtt.host      = document.getElementById("mqtthost").value;
    config.mqtt.port      = parseInt(document.getElementById("mqttport").value);
    config.mqtt.topic     = document.getElementById("mqtttopic").value;
    config.mqtt.autotopic = document.getElementById("mqttautotopic").checked;
    config.mqtt.user      = document.getElementById("mqttuser").value;
    config.mqtt.pswd      = document.getElementById("mqttpwd").value;
    config.mqtt.syncrate  = document.getElementById("syncrate").value;
    config.mqtt.mqttlog   = 0;
    if (parseInt($("input[name=\"mqttlog\"]:checked").val()) === 1) {
        config.mqtt.mqttlog = 1;
    }
    else{
        config.mqtt.mqttlog = 0;
    } 
    config.mqtt.mqttha = 0;
    if (parseInt($("input[name=\"mqttha\"]:checked").val()) === 1) {
        config.mqtt.mqttha = 1;
    }
    else{
        config.mqtt.mqttha = 0;
    } 
    uncommited();
}

function checkOctects(input) {
  var ipformat = /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  var call = document.getElementById(input);
  if (call.value.match(ipformat)) {
    return true;
  } else {
    alert("You have entered an invalid address on " + input);
    call.focus();
    return false;
  }

}

function savenetwork() {
  var wmode = 0;
  config.network.dhcp = 0;
  config.network.hide = 0;
  if (document.getElementById("inputtohide").style.display === "none") {
    var b = document.getElementById("ssid");
    config.network.ssid = b.options[b.selectedIndex].value;
  } else {
    config.network.ssid = document.getElementById("inputtohide").value;
  }
  if (document.getElementById("wmodeap").checked) {
    wmode = 1;
    config.network.bssid = "";
    if (!checkOctects("ipaddress")) {
      return;
    }
    if (!checkOctects("subnet")) {
      return;
    }
    config.network.apip = document.getElementById("ipaddress").value;
    config.network.apsubnet = document.getElementById("subnet").value;

    if (parseInt(document.querySelector("input[name=\"hideapenable\"]:checked").value) === 1) {
      config.network.hide = 1;
    } else {
      config.network.hide = 0;
    }
  } else {
    config.network.bssid = document.getElementById("wifibssid").value;
    if (parseInt(document.querySelector("input[name=\"dhcpenabled\"]:checked").value) === 1) {
      config.network.dhcp = 1;
    } else {

      config.network.dhcp = 0;

      if (!checkOctects("ipaddress")) {
        return;
      }
      if (!checkOctects("subnet")) {
        return;
      }
      if (!checkOctects("dnsadd")) {
        return;
      }
      if (!checkOctects("gateway")) {
        return;
      }

      config.network.ip = document.getElementById("ipaddress").value;
      config.network.dns = document.getElementById("dnsadd").value;
      config.network.subnet = document.getElementById("subnet").value;
      config.network.gateway = document.getElementById("gateway").value;
    }
  }
  config.network.wmode = wmode;
  config.network.pswd = document.getElementById("wifipass").value;

  config.network.fallbackmode = document.forms.fallbackmodeForm.fallbackmode.value;
  config.network.offtime = parseInt(document.getElementById("disable_wifi_after_seconds").value);
  uncommited();
}

var formData = new FormData();

function inProgress(callback) {
  $("body").load("esprfid.htm #progresscontent", function(responseTxt, statusTxt, xhr) {
    if (statusTxt === "success") {
      $(".progress").css("height", "40");
      $(".progress").css("font-size", "xx-large");
      var i = 0;
      var prg = setInterval(function() {
        $(".progress-bar").css("width", i + "%").attr("aria-valuenow", i).html(i + "%");
        i++;
        if (i === 101) {
          clearInterval(prg);
          var a = document.createElement("a");
          a.href = "http://" + config.general.hostnm + ".local";
          a.innerText = "Try to reconnect ESP";
          document.getElementById("reconnect").appendChild(a);
          document.getElementById("reconnect").style.display = "block";
          document.getElementById("updateprog").className = "progress-bar progress-bar-success";
          document.getElementById("updateprog").innerHTML = "Completed";
        }
      }, 500);
      switch (callback) {
        case "upload":
          $.ajax({
            url: "/update",
            type: "POST",
            data: formData,
            processData: false,
            contentType: false
          });
          break;
        case "commit":
          sendWebsocket(JSON.stringify(config));
          break;
        case "destroy":
          sendWebsocket("{\"command\":\"destroy\"}");
          break;
        case "restart":
          sendWebsocket("{\"command\":\"restart\"}");
          break;
        default:
          break;

      }
    }
  }).hide().fadeIn();
}

// Settings the device applies without a restart. Everything else (pins, reader, network, MQTT...)
// is only read at boot, so changing any of it still restarts the device.
var LIVE_SETTINGS = {
  general: ["openinghours", "openinghoursCourier", "openinghoursResident", "logdays", "logmaxkb"],
  ntp: ["interval", "requireconfirm"]
};
var configSaved = null; // the config as the device has it, to see what changed

function withoutLiveSettings(cfg) {
  var copy = JSON.parse(JSON.stringify(cfg));
  Object.keys(LIVE_SETTINGS).forEach(function(section) {
    LIVE_SETTINGS[section].forEach(function(key) {
      if (copy[section]) delete copy[section][key];
    });
  });
  return JSON.stringify(copy);
}

function configNeedsRestart() {
  return configSaved === null || withoutLiveSettings(config) !== withoutLiveSettings(configSaved);
}

function commit() {
  if (configNeedsRestart()) {
    inProgress("commit");
    return;
  }
  var message = JSON.parse(JSON.stringify(config));
  message.live = true;
  sendWebsocket(JSON.stringify(message));
}

function handleAP() {
  document.getElementById("ipaddress").value = config.network.apip;
  document.getElementById("subnet").value = config.network.apsubnet;
  document.getElementById("hideap").style.display = "block";
  document.getElementById("hideBSSID").style.display = "none";
  document.getElementById("scanb").style.display = "none";
  document.getElementById("ssid").style.display = "none";
  document.getElementById("dhcp").style.display = "none";
  $("#staticip1").slideDown();
  $("#staticip1").show();
  //document.getElementById("staticip1").style.display = "block";
  $("#staticip2").slideUp();
  //document.getElementById("staticip2").style.display = "none";
  document.getElementById("inputtohide").style.display = "block";
}

function handleDHCP() {
  if (document.querySelector("input[name=\"dhcpenabled\"]:checked").value === "1") {
    $("#staticip2").slideUp();
    $("#staticip1").slideUp();
  } else {
    document.getElementById("ipaddress").value = config.network.ip;
    document.getElementById("subnet").value = config.network.subnet;
    $("#staticip1").slideDown();
    $("#staticip1").show();
    $("#staticip2").slideDown();
    $("#staticip2").show();
  }
}

function handleSTA() {
  document.getElementById("hideap").style.display = "none";
  document.getElementById("hideBSSID").style.display = "block";
  document.getElementById("scanb").style.display = "block";
  document.getElementById("dhcp").style.display = "block";
  if (config.network.dhcp === 0) {
    $("input[name=\"dhcpenabled\"][value=\"0\"]").prop("checked", true);
  }
  handleDHCP();
}

function listnetwork() {

  document.getElementById("inputtohide").value = config.network.ssid;
  document.getElementById("wifipass").value = config.network.pswd;
  if (config.network.wmode === 1) {
    document.getElementById("wmodeap").checked = true;
    if (config.network.hide === 1) {
      $("input[name=\"hideapenable\"][value=\"1\"]").prop("checked", true);
    }
    handleAP();
  } else {
    document.getElementById("wmodesta").checked = true;
    document.getElementById("wifibssid").value = config.network.bssid;
    document.getElementById("dnsadd").value = config.network.dns;
    document.getElementById("gateway").value = config.network.gateway;
    handleSTA();
  }
  document.forms.fallbackmodeForm.fallbackmode.value = config.network.fallbackmode;
  document.getElementById("disable_wifi_after_seconds").value = config.network.offtime;

}

var OH_ICONS = {
  all: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  none: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
  copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15V6a2 2 0 0 1 2-2h9"></path></svg>'
};

function pad2(n) { return (n < 10 ? "0" : "") + n; }

// "06:00-12:00, 14:00-23:00" for a 24 char flag string, "Closed" / "All day" for the extremes
function summarizeDay(flags) {
  if (flags.indexOf("0") < 0) return "All day";
  if (flags.indexOf("1") < 0) return "Closed";
  var parts = [], start = -1;
  for (var h = 0; h <= 24; h++) {
    var on = h < 24 && flags[h] == "1";
    if (on && start < 0) start = h;
    if (!on && start >= 0) { parts.push(pad2(start) + ":00-" + pad2(h) + ":00"); start = -1; }
  }
  return parts.join(", ");
}

function ohRowFlags(row) {
  return Array.from(row.querySelectorAll(".oh-cell")).map(function(c) { return c.classList.contains("on") ? "1" : "0"; }).join("");
}

function ohUpdateSummary(row) {
  row.querySelector(".oh-summary").textContent = summarizeDay(ohRowFlags(row));
}

function ohSetRow(row, flags) {
  Array.from(row.querySelectorAll(".oh-cell")).forEach(function(c, h) { c.classList.toggle("on", flags[h] == "1"); });
  ohUpdateSummary(row);
}

function ohButton(icon, label, title, onclick) {
  var b = document.createElement("button");
  b.type = "button";
  b.className = "oh-btn";
  b.title = title;
  b.innerHTML = icon + "<span>" + label + "</span>";
  b.addEventListener("click", onclick);
  return b;
}

function populateOpeningHours() {
  var openingHours = ohSchedules[ohRole];
  // a fresh table every time: the drag handlers below are added per draw, and stacked handlers
  // undo each other (two of them toggled a cell on and straight back off)
  var oldTable = document.getElementById("openinghours");
  var table = oldTable.cloneNode(false);
  oldTable.parentNode.replaceChild(table, oldTable);
  table.className = "oh-table";
  var rows = [];
  var painting = null; // true/false while dragging, null otherwise

  function paint(cell) {
    if (painting === null || cell.classList.contains("on") === painting) return;
    cell.classList.toggle("on", painting);
    ohUpdateSummary(cell.parentNode.parentNode);
  }
  function cellFromPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    return el && el.classList && el.classList.contains("oh-cell") ? el : null;
  }

  var head = document.createElement("tr");
  head.appendChild(document.createElement("th"));
  var hoursTh = document.createElement("th");
  hoursTh.className = "oh-hours";
  for (var hh = 0; hh < 24; hh++) {
    var tick = document.createElement("span");
    tick.textContent = hh % 3 == 0 ? pad2(hh) : "";
    hoursTh.appendChild(tick);
  }
  head.appendChild(hoursTh);
  head.appendChild(document.createElement("th"));
  table.appendChild(head);

  var weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  for (var day = 0; day < 7; day++) {
    var tr = document.createElement("tr");
    tr.className = "oh-row";
    var name = document.createElement("td");
    name.className = "oh-day";
    name.textContent = weekDays[day];
    tr.appendChild(name);

    var strip = document.createElement("td");
    strip.className = "oh-strip";
    for (var h = 0; h < 24; h++) {
      var cell = document.createElement("span");
      cell.className = "oh-cell" + (openingHours[day][h] == "1" ? " on" : "");
      cell.title = weekDays[day] + " " + pad2(h) + ":00-" + pad2((h + 1) % 24) + ":00";
      strip.appendChild(cell);
    }
    tr.appendChild(strip);

    var side = document.createElement("td");
    side.className = "oh-side";
    var summary = document.createElement("span");
    summary.className = "oh-summary";
    side.appendChild(summary);
    (function(row) {
      side.appendChild(ohButton(OH_ICONS.all, "All", "Open all day", function() { ohSetRow(row, "111111111111111111111111"); }));
      side.appendChild(ohButton(OH_ICONS.none, "None", "Closed all day", function() { ohSetRow(row, "000000000000000000000000"); }));
    })(tr);
    tr.appendChild(side);
    table.appendChild(tr);
    rows.push(tr);
    ohUpdateSummary(tr);
  }

  // drag to paint: the first cell decides whether the stroke opens or closes hours
  table.addEventListener("mousedown", function(e) {
    if (!e.target.classList.contains("oh-cell")) return;
    painting = !e.target.classList.contains("on");
    paint(e.target);
    e.preventDefault();
  });
  table.addEventListener("mouseover", function(e) {
    if (e.target.classList.contains("oh-cell")) paint(e.target);
  });
  if (window.ohMouseUp) document.removeEventListener("mouseup", window.ohMouseUp);
  window.ohMouseUp = function() { painting = null; };
  document.addEventListener("mouseup", window.ohMouseUp);
  table.addEventListener("touchstart", function(e) {
    var t = e.touches[0], c = cellFromPoint(t.clientX, t.clientY);
    if (!c) return;
    painting = !c.classList.contains("on");
    paint(c);
    e.preventDefault();
  }, { passive: false });
  table.addEventListener("touchmove", function(e) {
    var t = e.touches[0], c = cellFromPoint(t.clientX, t.clientY);
    if (c) paint(c);
    e.preventDefault();
  }, { passive: false });
  table.addEventListener("touchend", function() { painting = null; });

  var bar = document.getElementById("openinghours-tools");
  bar.innerHTML = "";
  bar.appendChild(ohButton(OH_ICONS.copy, "Copy Monday to all days", "Apply Monday's hours to every day", function() {
    var monday = ohRowFlags(rows[0]);
    rows.forEach(function(r) { ohSetRow(r, monday); });
  }));
  bar.appendChild(ohButton(OH_ICONS.all, "Open all week", "Open 24 hours every day", function() {
    rows.forEach(function(r) { ohSetRow(r, "111111111111111111111111"); });
  }));
  bar.appendChild(ohButton(OH_ICONS.none, "Close all week", "Closed every day", function() {
    rows.forEach(function(r) { ohSetRow(r, "000000000000000000000000"); });
  }));
}

function listgeneral() {
  document.getElementById("adminpwd").value = config.general.pswd;
  document.getElementById("hostname").value = config.general.hostnm;
  document.getElementById("autorestart").value = config.general.restart;
  document.getElementById("autorestart-custom").value = config.general.restart;
  // if value is not same as the restart option, it's custom
  var checkedOption = document.querySelector("#content #autorestart option:checked");
  if(!checkedOption || parseInt(checkedOption.value) != config.general.restart) {
    $("#autorestart-custom").removeClass("hidden");
    document.getElementById("autorestart").value = "custom";
  }
  $("#autorestart").on("change", function() {
    if (this.value == "custom") {
      $("#autorestart-custom").removeClass("hidden");
    } else {
      $("#autorestart-custom").addClass("hidden");
    }
  });
  // old configs have no retention keys, show the firmware defaults
  document.getElementById("logdays").value = config.general.logdays !== undefined ? config.general.logdays : 30;
  document.getElementById("logmaxkb").value = config.general.logmaxkb !== undefined ? config.general.logmaxkb : 64;
  ohLoadSchedules();
  populateOpeningHours();
}

function listmqtt() {
    if (config.mqtt.enabled === 1) {
        $("input[name=\"mqttEnabled\"][value=\"1\"]").prop("checked", true);
    }
    document.getElementById("mqtthost").value = config.mqtt.host;
    document.getElementById("mqttport").value = config.mqtt.port;
    document.getElementById("mqtttopic").value = config.mqtt.topic;
    document.getElementById("mqttautotopic").checked = config.mqtt.autotopic;
    document.getElementById("mqttuser").value = config.mqtt.user;
    document.getElementById("mqttpwd").value = config.mqtt.pswd;
    document.getElementById("syncrate").value = config.mqtt.syncrate || 180;
    if (config.mqtt.mqttlog === 1) {
        $("input[name=\"mqttlog\"][value=\"1\"]").prop("checked", true);
    }
    if (config.mqtt.mqttha === 1) {
      $("input[name=\"mqttha\"][value=\"1\"]").prop("checked", true);
    }
    
}

function getFileList() {
    sendWebsocket("{\"command\":\"listfiles\", \"page\":" + page + "}");
}

function listBSSID() {
  var select = document.getElementById("ssid");
  document.getElementById("wifibssid").value = select.options[select.selectedIndex].bssidvalue;
}

function listSSID(obj) {
  var select = document.getElementById("ssid");
  for (var i = 0; i < obj.list.length; i++) {
    var x = parseInt(obj.list[i].rssi);
    var percentage = Math.min(Math.max(2 * (x + 100), 0), 100);
    var opt = document.createElement("option");
    opt.value = obj.list[i].ssid;
    opt.bssidvalue = obj.list[i].bssid;
    opt.innerHTML = "BSSID: " + obj.list[i].bssid + ", Signal Strength: %" + percentage + ", Network: " + obj.list[i].ssid;
    select.appendChild(opt);
  }
  document.getElementById("scanb").innerHTML = "Re-Scan";
  listBSSID();
}

function scanWifi() {
  sendWebsocket("{\"command\":\"scan\"}");
  document.getElementById("scanb").innerHTML = "...";
  document.getElementById("inputtohide").style.display = "none";
  var node = document.getElementById("ssid");
  node.style.display = "inline";
  while (node.hasChildNodes()) {
    node.removeChild(node.lastChild);
  }
}

function getUsers() {
  sendWebsocketWithRetry("{\"command\":\"userlist\", \"page\":" + page + "}");
}

function getEvents() {
  getLogs("event");
}

// Logs are read newest first, one device page at a time. The first page is shown as soon as it
// arrives; "Load older records" asks for the page before it. The device keeps no paging state:
// every request names the byte offset (logEnd) the records must stop at.
var logKind = "latest";
var logEnd = 0; // start offset of the oldest page shown, 0 when nothing older is left
var logRequestId = 0;
var logRequestEnd; // "end" of the request in flight, undefined for the first page
var logRetryTimer = null;
var logRetries = 0; // retries in a row without an answer
var LOG_MAX_RETRIES = 3;

function logElement(prefix) {
  return document.getElementById(prefix + logKind + "logbtn");
}

function requestLogPage(end) {
  clearTimeout(logRetryTimer);
  logRequestEnd = end;
  var request = { command: "getlogpage", filename: theCurrentLogFile, requestid: ++logRequestId };
  if (end !== undefined) request.end = end;
  sendWebsocket(JSON.stringify(request));
  var id = logRequestId;
  // no reply (dropped message, device busy): ask again, the request is idempotent
  logRetryTimer = setTimeout(function() {
    if (id === logRequestId) retryLogPage(end, id);
  }, 10000);
}

// the device has not answered: ask again a few times, then say so and tell the device to drop the requests
function retryLogPage(end, id) {
  if (logRetries < LOG_MAX_RETRIES) {
    logRetries++;
    requestLogPage(end);
    return;
  }
  giveUpLogPage(id);
}

function giveUpLogPage(id) {
  clearTimeout(logRetryTimer);
  sendWebsocket(JSON.stringify({ command: "cancellogpage", requestid: id }));
  logRequestId++; // any late answer is now ignored
  var box = document.getElementById("loading-img");
  box.innerHTML = "<h5>The device is not responding. It restarts itself if it stays stuck for more than 10 seconds; please wait a minute, then try again.</h5>" +
    "<button type=\"button\" class=\"btn btn-default btn-sm\" onclick=\"getLogs(logKind)\">" +
    "<svg viewBox=\"0 0 24 24\" width=\"14\" height=\"14\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" style=\"vertical-align:-2px;margin-right:6px\"><path d=\"M3 12a9 9 0 1 0 3-6.7\"/><path d=\"M3 4v5h5\"/></svg>Try again</button>";
  box.style.display = "block";
}

function getLogs(kind) {
  logKind = kind;
  logEnd = 0;
  logRetries = 0;
  document.getElementById("loading-img").innerHTML = "<h5>Please wait while fetching data...<span id=\"loadpages\"></span></h5><br>";
  logElement("older").disabled = true;
  logElement("save").disabled = true;
  logElement("clear").disabled = true;
  document.getElementById(kind + "logsummary").textContent = "";
  requestLogPage();
}

function loadOlderLogs() {
  if (logEnd === 0) return;
  logElement("older").disabled = true;
  document.getElementById("loading-img").style.display = "block";
  requestLogPage(logEnd);
}

function receiveLogPage(obj) {
  if (obj.requestid !== logRequestId) return; // answer to an old request, ignore
  clearTimeout(logRetryTimer);
  if (obj.result === false) {
    // device out of memory or busy, try the same page again shortly
    var id = logRequestId;
    logRetryTimer = setTimeout(function() {
      if (id === logRequestId) retryLogPage(logRequestEnd, id);
    }, 1500);
    return;
  }
  logRetries = 0;
  data = data.concat(obj.list);
  var older = obj.more && obj.start < (logRequestEnd === undefined ? Infinity : logRequestEnd);
  logEnd = older ? obj.start : 0;
  if (obj.list.length === 0 && older) { // only a long line in this stretch, go on to the next
    requestLogPage(logEnd);
    return;
  }
  var table = FooTable.get(logKind === "latest" ? "#latestlogtable" : "#eventtable");
  if (table) table.destroy();
  if (logKind === "latest") initLatestLogTable(); else initEventTable();
  document.getElementById("loading-img").style.display = "none";
  logElement("older").disabled = logEnd === 0;
  logElement("save").disabled = false;
  // only the main logs can be cleared here, the others from the maintenance section
  logElement("clear").disabled = theCurrentLogFile !== (logKind === "latest" ? "/latestlog.json" : "/eventlog.json");
  document.getElementById(logKind + "logsummary").textContent =
    "Showing the " + data.length + " most recent records" + (logEnd === 0 ? "" : ". Download includes the entire log.");
}

function downloadEntireLog(kind) {
  var button = document.getElementById("save" + kind + "logbtn");
  button.disabled = true;
  $.ajax({ url: "/logdata", data: { filename: theCurrentLogFile }, dataType: "text", cache: false })
    .done(function(text) {
      var records = text.split(/\r?\n/).filter(function(line) { return line.trim().length > 0; });
      file.type = kind === "latest" ? "esp-rfid-accesslog" : "esp-rfid-eventlog";
      file.list = records;
      saveLogfile(file, kind === "latest" ? "downloadLatest" : "downloadEvent",
        kind === "latest" ? "esp-rfid-accesslog.json" : "esp-rfid-eventlog.json");
    })
    .fail(function() { alert("Failed to download the log, please try again."); })
    .always(function() { button.disabled = false; });
}

function isVisible(e) {
  return !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
}

function listSCAN(obj) {
  var elm = document.getElementById("usersbanner");
  if (isVisible(elm)) {
    if (obj.known === 1) {
      $(".fooicon-remove").click();
      document.querySelector("input.form-control[type=text]").value = obj.uid;
      $(".fooicon-search").click();
    } else {
      $(".footable-add").click();
      document.getElementById("uid").value = obj.uid;
      document.getElementById("picctype").value = obj.type;
      document.getElementById("username").value = obj.user;
      document.getElementById("acctype").value = obj.acctype;
    }
  }
}

// Replies carry the page they answer. Anything that is not the page we are waiting for is a
// duplicate (retry, slow reply) and must not be appended or advance the paging a second time.
function isStalePage(obj) {
  return obj.page !== undefined && obj.page !== page;
}

var listRetryTimer = null;
// the device answers result:false when it is out of memory; ask again shortly instead of hanging
function retryListPage(resultof) {
  var modes = { userlist: "userlist" };
  if (!modes[resultof]) return false;
  clearTimeout(listRetryTimer);
  listRetryTimer = setTimeout(function() {
    var cmd = { command: modes[resultof], page: page };
    sendWebsocket(JSON.stringify(cmd));
  }, 1500);
  return true;
}

function getnextpage(mode) {
  if (!backupstarted) {
    document.getElementById("loadpages").innerHTML = "Loading " + page + "/" + haspages;
  }

  // check received previous page

  if (page < haspages) {
    page = page + 1;
    var commandtosend = {};
    commandtosend.command = mode;
    commandtosend.page = page;
    sendWebsocketWithRetry(JSON.stringify(commandtosend));
  } else if (page == haspages) {
    backupstarted = false;
  }
}

function builddata(obj) {
  data = data.concat(obj.list);
}

function testRelay(xnum) {
  sendWebsocket("{\"command\":\"testrelay" + xnum + "\"}");
}

function colorStatusbar(ref) {
  var percentage = ref.style.width.slice(0, -1);
  if (percentage > 50) {
    ref.className = "progress-bar progress-bar-success";
  } else if (percentage > 25) {
    ref.className = "progress-bar progress-bar-warning";
  } else {
    ref.class = "progress-bar progress-bar-danger";
  }
}

function removeModal() {
  $("#restoremodal").modal("hide");
  $("body").removeClass("modal-open");
  $("body").css("padding-right", "0px");
  $(".modal-backdrop").remove();
}

function listStats() {
  removeModal();
  version = ajaxobj.version;
  document.getElementById("chip").innerHTML = ajaxobj.chipid;
  document.getElementById("cpu").innerHTML = ajaxobj.cpu + " Mhz";
  document.getElementById("uptime").innerHTML = ajaxobj.uptime;
  document.getElementById("resetreason").textContent = ajaxobj.reset || "unknown";
  document.getElementById("heapfrag").textContent = ajaxobj.heapfrag + "% (largest free block " + ajaxobj.maxblock + " Bytes)";
  document.getElementById("heap").innerHTML = ajaxobj.heap + " Bytes";
  document.getElementById("heap").style.width = (ajaxobj.heap * 100) / 40960 + "%";
  colorStatusbar(document.getElementById("heap"));
  document.getElementById("flash").innerHTML = ajaxobj.availsize + " Bytes";
  document.getElementById("flash").style.width = (ajaxobj.availsize * 100) / (ajaxobj.availsize + ajaxobj.sketchsize) + "%";
  colorStatusbar(document.getElementById("flash"));
  document.getElementById("spiffs").innerHTML = ajaxobj.availspiffs + " Bytes";
  document.getElementById("spiffs").style.width = (ajaxobj.availspiffs * 100) / ajaxobj.spiffssize + "%";
  colorStatusbar(document.getElementById("spiffs"));
  document.getElementById("ssidstat").innerHTML = ajaxobj.ssid;
  document.getElementById("ip").innerHTML = ajaxobj.ip;
  document.getElementById("gate").innerHTML = ajaxobj.gateway;
  document.getElementById("mask").innerHTML = ajaxobj.netmask;
  document.getElementById("dns").innerHTML = ajaxobj.dns;
  document.getElementById("mac").innerHTML = ajaxobj.mac;
  document.getElementById("sver").innerText = version;
  document.getElementById("systemname").innerHTML = ajaxobj.hostname;
  document.getElementById("systemnamedevice").innerHTML = ajaxobj.hostname;
  $("#mainver").text(version);
  sendWebsocket("{\"command\":\"gettime\"}");
}

function getContent(contentname) {
  stopLiveLog();
  clearTimeout(logRetryTimer); logRequestId++; // drop answers to a log page of the view being left
  $("#dismiss").click();
  $(".overlay").fadeOut().promise().done(function() {
    var content = $(contentname).html();
    $("#ajaxcontent").html(content).promise().done(function() {
      switch (contentname) {
        case "#statuscontent":
          listStats();
          break;
        case "#backupcontent":
          break;
        case "#ntpcontent":
          listntp();
          break;
        case "#mqttcontent":
          listmqtt();
          break;
        case "#generalcontent":
          listgeneral();
          break;
        case "#hardwarecontent":
          listhardware();
          break;
        case "#livelogcontent":
          startLiveLog();
          break;
        case "#logmaintenancecontent":
          page = 1;
          data = [];
          getFileList();
          break;
        case "#networkcontent":
          listnetwork();
          break;
        case "#logcontent":
          page = 1;
          data = [];
          listlog();
          break;
        case "#userscontent":
          page = 1;
          data = [];
          getUsers();
          break;
        case "#eventcontent":
          page = 1;
          data = [];
          getEvents();
          break;
        default:
          break;
      }
      $("[data-toggle=\"popover\"]").popover({
        container: "body"
      });
      $(this).hide().fadeIn();
    });
  });
}

function backupuser() {
  page = 1;
  backupstarted = true;
  data = [];
  var commandtosend = {};
  commandtosend.command = "userlist";
  commandtosend.page = page;
  sendWebsocketWithRetry(JSON.stringify(commandtosend));
}

function backupset() {
  saveLogfile(config,"downloadSet","esp-rfid-settings.json")
}

function piccBackup(obj) {
  saveLogfile(obj,"downloadUser","esp-rfid-users.json")
  backupstarted = false;
}

function restoreSet() {
  var input = document.getElementById("restoreSet");
  var reader = new FileReader();
  if ("files" in input) {
    if (input.files.length === 0) {
      alert("You did not select file to restore!");
    } else {
      reader.onload = function() {
        var json;
        try {
          json = JSON.parse(reader.result);
        } catch (e) {
          alert("Not a valid backup file!");
          return;
        }
        if (json.command === "configfile") {
          var x = confirm("File seems to be valid, do you wish to continue?");
          if (x) {
            config = json;
            uncommited();
          }
        }
      };
      reader.readAsText(input.files[0]);
    }
  }
}

function restore1by1(i, len, data) {
  var part = 100 / len;
  document.getElementById("dynamic").style.width = part * (i + 1) + "%";
  var datatosend = {};
  datatosend.command = "userfile";
  datatosend.uid = data[i].uid;
  datatosend.pincode = data[i].pincode;
  datatosend.user = data[i].username;
  datatosend.acctype = data[i].acctype;
  datatosend.validsince = data[i].validsince;
  datatosend.validuntil = data[i].validuntil;
  sendWebsocketWithRetry(JSON.stringify(datatosend));
  slot++;
  if (slot === len) {
    document.getElementById("dynamic").className = "progress-bar progress-bar-success";
    document.getElementById("dynamic").innerHTML = "Completed";
    document.getElementById("dynamic").style.width = "100%";
    restorestarted = false;
    completed = true;
    slot = 0;
    recordstorestore = 0;
    document.getElementById("restoreclose").style.display = "block";
  }
}

function restoreUser() {
  var input = document.getElementById("restoreUser");
  var reader = new FileReader();
  if ("files" in input) {
    if (input.files.length === 0) {
      alert("You did not select any file to restore");
    } else {
      reader.onload = function() {
        var json;
        try {
          json = JSON.parse(reader.result);
        } catch (e) {
          alert("Not a valid backup file");
          return;
        }
        if (json.type === "esp-rfid-userbackup") {
          var x = confirm("File seems to be valid, do you wish to continue?");
          if (x) {
            recordstorestore = json.list.length;
            data = json.list;
            restorestarted = true;
            completed = false;
            $("#restoremodal").modal({
              backdrop: "static",
              keyboard: false
            });
            restore1by1(slot, recordstorestore, data);
          }
        }
      };
      reader.readAsText(input.files[0]);
    }
  }
}

function twoDigits(value) {
  if (value < 10) {
    return "0" + value;
  }
  return value;
}

function initFileListTable() {
  jQuery(function($) {
    ft = window.FooTable.init("#spifftable", {
      columns: [{
          "name": "filename",
          "title": "File Name",
          "type": "text",
          "sorted": true,
          "direction": "ASC"
        },
        {
          "name": "filename",
          "title": "File Type",
          "parser": function(value) 
          {
            if (value === "/latestlog.json") 
            {
              return("Main Access Log");
            }
            if (value === "/eventlog.json") 
            {
              return("Main Event Log");
            }
            if (value.indexOf("latestlog") >= 0)
            {
              return("Access Log");
            }
            if (value.indexOf("eventlog") >= 0)
            {
              return("Event Log");
            }
            return("Log file");
          }
        },
        {
          "name": "filesize",
          "title": "Size (KB)",
          "breakpoints": "xs sm",
          "parser": function(value) {
              value = value / 1024;
              return (
                value
                  .toFixed(2) // always two decimal digits
                  .replace('.', ',') // replace decimal point character with ,
                  .replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.') + ' KB'
              ) // use . as a separator

            }
        },
        {
          "name":"filename",
          "title":"Action",
          "type":"text",
          "formatter": function (value) 
          {
            var actions = $('<div/>')

            var user_button = ($('<a/>', {'class':'btn btn-sm btn-default','filename':value})
                .append($('<span/>', {'class': 'glyphicon glyphicon-trash'}))
                .on("click", this, deletefile))
                .appendTo(actions); 
            var user_button = ($('<a/>', {'class':'btn btn-sm btn-default','filename':value})
                .append($('<span/>', {'class': 'glyphicon glyphicon-search'}))
                .on("click", this, viewfile))
                .appendTo(actions);
            var user_button = ($('<a/>', {'class':'btn btn-sm btn-default','filename':value})
                .append($('<span/>', {'class': 'glyphicon glyphicon-resize-full'}))
                .on("click", this, splitfile))
                .appendTo(actions);
            
            if ( (value === "/latestlog.json") || (value === "/eventlog.json") )
            {
              var user_button = ($('<a/>', {'class':'btn btn-sm btn-default','filename':value})
              .append($('<span/>', {'class': 'glyphicon glyphicon-refresh'}))
              .on("click", this, rollover))
              .appendTo(actions);
            } 

            return actions;
          }
      }

      ],
      rows: data
    });
    function rollover(e)
    { 
      sendWebsocket("{\"command\":\"logMaintenance\" , \"action\":\"rollover\", \"filename\":\"" + this.getAttribute('filename') + "\"}");
    }
    function splitfile(e)
    { 
      sendWebsocket("{\"command\":\"logMaintenance\" , \"action\":\"split\", \"filename\":\"" + this.getAttribute('filename') + "\"}");
    }
    function viewfile(e)
    { 
      theCurrentLogFile = this.getAttribute('filename');
      if (theCurrentLogFile.indexOf("latestlog") >= 0)
      {
        getContent("#logcontent");
      }
      if (theCurrentLogFile.indexOf("eventlog") >= 0)
      {
        getContent("#eventcontent");
      }

    }
    function deletefile(e)
    { 
      if (confirm("Really delete " + this.getAttribute('filename') + " ? This can not be undone!"))
      {
        sendWebsocket("{\"command\":\"logMaintenance\" , \"action\":\"delete\", \"filename\":\"" + this.getAttribute('filename') + "\"}");
      }
    }
  });
}

function initEventTable() {
  var newlist = [];
  for (var i = 0; i < data.length; i++) {
    newlist[i] = {};
    newlist[i].options = {};
    newlist[i].value = {};
    var dup = {};
    try {
      dup = JSON.parse(data[i]);
      dup.uid = i;
    } catch(e)
    {
      dup = {"uid":i,"type":"ERRO","src":"WEBIF","desc":"Error in logfile entry","data":data[i],"time":1}
    }
    newlist[i].value = dup;
    var c = dup.type;
    switch (c) {
      case "WARN":
        newlist[i].options.classes = "warning";
        break;
      case "INFO":
        newlist[i].options.classes = "info";
        break;
      case "ERRO":
        newlist[i].options.classes = "danger";
        break;
      default:
        break;
    }

  }
  jQuery(function($) {
    ft = window.FooTable.init("#eventtable", {
      columns: [{
          "name": "uid",
          "title": "ID",
          "type": "text",
          "sorted": true,
          "direction": "DESC"
        },
        {
          "name": "type",
          "title": "Event Type",
          "type": "text"
        },
        {
          "name": "src",
          "title": "Source"
        },
        {
          "name": "desc",
          "title": "Description"
        },
        {
          "name": "data",
          "title": "Additional Data",
          "breakpoints": "xs sm",
          "style": "font-family:monospace"
        },
        {
          "name": "time",
          "title": "Date",
          "parser": function(value) {
            if (value < 1520665101) {
              return value;
            } else {  
              var comp = new Date();
              value = Math.floor(value + ((comp.getTimezoneOffset() * 60) * -1));
              var vuepoch = new Date(value * 1000);
              var formatted = vuepoch.getUTCFullYear() +
                "-" + twoDigits(vuepoch.getUTCMonth() + 1) +
                "-" + twoDigits(vuepoch.getUTCDate()) +
                "-" + twoDigits(vuepoch.getUTCHours()) +
                ":" + twoDigits(vuepoch.getUTCMinutes()) +
                ":" + twoDigits(vuepoch.getUTCSeconds());
              return formatted;
            }
          },
          "breakpoints": "xs sm"
        }
      ],
      rows: newlist
    });
  });
}

function initLatestLogTable() {
  var newlist = [];
  for (var i = 0; i < data.length; i++) {
    newlist[i] = {};
    newlist[i].options = {};
    newlist[i].value = {};
    try {
      var dup = JSON.parse(data[i]);
    } catch(e)
    {
      var dup = {"uid":0,"acctype":99,"timestamp":0,"username":"Error in logfile entry"}
    }
    newlist[i].value = dup;
    var c = dup.access;
    switch (c) {
      case 1:
        newlist[i].options.classes = "success";
        break;
      case 0:
        newlist[i].options.classes = "danger";
        break;
      default:
        break;
    }
  }
  jQuery(function($) {
    ft = window.FooTable.init("#latestlogtable", {
      columns: [{
          "name": "timestamp",
          "title": "Date",
          "parser": function(value) {
            var comp = new Date();
            value = Math.floor(value + ((comp.getTimezoneOffset() * 60) * -1));
            var vuepoch = new Date(value * 1000);
            var formatted = vuepoch.getUTCFullYear() +
              "-" + twoDigits(vuepoch.getUTCMonth() + 1) +
              "-" + twoDigits(vuepoch.getUTCDate()) +
              "-" + twoDigits(vuepoch.getUTCHours()) +
              ":" + twoDigits(vuepoch.getUTCMinutes()) +
              ":" + twoDigits(vuepoch.getUTCSeconds());
            return formatted;
          },
          "sorted": true,
          "direction": "DESC"
        },
        {
          "name": "uid",
          "title": "UID",
          "type": "text",
          "style": "font-family:monospace"
        },
        {
          "name": "username",
          "title": "User Name or Label"
        },
        {
          "name": "acctype",
          "title": "Role",
          "breakpoints": "xs sm",
          "parser": function(value) {
              return accTypeName(value);
            }
        },
        {
          "name": "access",
          "title": "Access",
          "breakpoints": "xs sm",
          "parser": function(value) {
            if (value === 1) {
              return "Granted";
            } else if (value === 0) {
              return "Denied";
            } else {
              return "Unknown";
            }
          }
        }
      ],
      rows: newlist
    });
  });
}

function initUserTable() {
  updateUserModalForm();
  jQuery(function($) {
    var $modal = $("#editor-modal"),
      $editor = $("#editor"),
      $editorTitle = $("#editor-title"),
      ft = window.FooTable.init("#usertable", {
        columns: [{
            "name": "uid",
            "title": "UID",
            "type": "text",
            "style": "font-family:monospace"
          },
          {
            "name": "pincode",
            "title": "Pin code",
            "type": "text",
            "visible": false
          },
          {
            "name": "username",
            "title": "User Name or Label"
          },
          {
            "name": "acctype",
            "title": "Access Door " + config.hardware.doorname || "1",
            "breakpoints": "xs",
            "parser": function(value) {
              return accTypeName(value);
            },
          },
          {
            "name": "acctype2",
            "title": "Access Door " + config.hardware.relay2?.doorname || "2",
            "breakpoints": "xs",
            "visible": false,
            "parser": function(value) {
              return accTypeName(value);
            },
          },
          {
            "name": "acctype3",
            "title": "Access Door " + config.hardware.relay3?.doorname || "3",
            "breakpoints": "xs",
            "visible": false,
            "parser": function(value) {
              return accTypeName(value);
            },
          },
          {
            "name": "acctype4",
            "title": "Access Door " + config.hardware.relay4?.doorname || "4",
            "breakpoints": "xs",
            "visible": false,
            "parser": function(value) {
              return accTypeName(value);
            },
          },
          {
            "name": "validsince",
            "title": "Valid Since",
            "breakpoints": "xs sm",
            "parser": function(value) {
              var comp = new Date();
              var vuepoch;
              if (value) {
                value = Math.floor(value + ((comp.getTimezoneOffset() * 60) * -1));
                vuepoch = new Date(value * 1000);
              } else {
                vuepoch = new Date(0);
              }
              var formatted = vuepoch.getFullYear() +
                "-" + twoDigits(vuepoch.getMonth() + 1) +
                "-" + twoDigits(vuepoch.getDate());
              return formatted;
            },
          },
          {
            "name": "validuntil",
            "title": "Valid Until",
            "breakpoints": "xs sm",
            "parser": function(value) {
              var comp = new Date();
              value = Math.floor(value + ((comp.getTimezoneOffset() * 60) * -1));
              var vuepoch = new Date(value * 1000);
              var formatted = vuepoch.getFullYear() +
                "-" + twoDigits(vuepoch.getMonth() + 1) +
                "-" + twoDigits(vuepoch.getDate());
              return formatted;
            }
          }
        ],
        rows: data,
        editing: {
          showText: "<span class=\"fooicon fooicon-pencil\" aria-hidden=\"true\"></span> Edit Users",
          addText: "New User",
          addRow: function() {
            $editor[0].reset();
            $editorTitle.text("Add a new User");
            $modal.modal("show");
          },
          editRow: function(row) {
            var acctypefinder;
            var values = row.val();

            function giveAccType(xnum){
              var xval;
              if (xnum===1) xval = values.acctype;
              if (xnum===2) xval = values.acctype2;
              if (xnum===3) xval = values.acctype3;
              if (xnum===4) xval = values.acctype4;
              return accTypeCode(xval);
            }
            $editor.find("#uid").val(values.uid);
            $editor.find("#pincode").val(values.pincode);
            $editor.find("#username").val(values.username);
            $editor.find("#acctype").val(giveAccType(1));
            $editor.find("#acctype2").val(giveAccType(2));
            $editor.find("#acctype3").val(giveAccType(3));
            $editor.find("#acctype4").val(giveAccType(4));
            $editor.find("#validsince").val(values.validsince);
            $editor.find("#validuntil").val(values.validuntil);
            $modal.data("row", row);
            $editorTitle.text("Edit User # " + values.username);
            $modal.modal("show");
          },
          deleteRow: function(row) {
            var uid = row.value.uid;
            var username = row.value.username;
            if (confirm("This will remove " + uid + " : " + username + " from database. Are you sure?")) {
              var jsontosend = "{\"uid\":\"" + uid + "\",\"command\":\"remove\"}";
              sendWebsocket(jsontosend);
              row.delete();
            }
          }
        },
        paging: {
          size: 10
        },
        components: {
          filtering: window.FooTable.MyFiltering
        }
      }),
      uid = 10001;
    $editor.on("submit", function(e) {
      if (this.checkValidity && !this.checkValidity()) {
        return;
      }
      e.preventDefault();
      var row = $modal.data("row"),
        values = {
          uid: $editor.find("#uid").val(),
          pincode: $editor.find("#pincode").val(),
          username: $editor.find("#username").val(),
          acctype: parseInt($editor.find("#acctype").val()),
          acctype2: parseInt($editor.find("#acctype2").val()),
          acctype3: parseInt($editor.find("#acctype3").val()),
          acctype4: parseInt($editor.find("#acctype4").val()),
          validsince: (new Date($editor.find("#validsince").val()).getTime() / 1000),
          validuntil: (new Date($editor.find("#validuntil").val()).getTime() / 1000)
        };
      if (row instanceof window.FooTable.Row) {
        row.delete();
        values.id = uid++;
        ft.rows.add(values);
      } else {
        values.id = uid++;
        ft.rows.add(values);
      }
      var datatosend = {};
      datatosend.command = "userfile";
      datatosend.uid = $editor.find("#uid").val();
      datatosend.pincode = $editor.find("#pincode").val();
      datatosend.user = $editor.find("#username").val();
      datatosend.acctype = parseInt($editor.find("#acctype").val());
      datatosend.acctype2 = parseInt($editor.find("#acctype2").val());
      datatosend.acctype3 = parseInt($editor.find("#acctype3").val());
      datatosend.acctype4 = parseInt($editor.find("#acctype4").val());
      var validsince = $editor.find("#validsince").val();
      var vsepoch = (new Date(validsince).getTime() / 1000);
      datatosend.validsince = vsepoch;
      var validuntil = $editor.find("#validuntil").val();
      var vuepoch = (new Date(validuntil).getTime() / 1000);
      datatosend.validuntil = vuepoch;
      sendWebsocket(JSON.stringify(datatosend));
      $modal.modal("hide");
    });
  });

  ft = FooTable.get('#usertable');
  for (var i=2; i<= maxNumRelays; i++)
  {
    if (i<= numRelays) 
    {
      ft.columns.get("acctype"+i).visible=true;
    }
    else
    {
      ft.columns.get("acctype"+i).visible=false;
    }  
    ft.draw();
  }
}

// Live log page: ask the device for lines newer than the last one seen every two seconds. The device
// keeps no state about the page, so leaving the page just stops asking.
var liveLogTimer = null;
var liveLogBoot = 0;
var liveLogSeen = 0;
var liveLogPaused = false;
var LIVELOG_MAX_LINES = 500;

function stopLiveLog() {
  clearTimeout(liveLogTimer);
  liveLogTimer = null;
}

function startLiveLog() {
  stopLiveLog();
  liveLogBoot = 0;
  liveLogSeen = 0;
  liveLogPaused = false;
  pollLiveLog();
}

function pollLiveLog() {
  if (!document.getElementById("livelogbox")) { // page left
    stopLiveLog();
    return;
  }
  if (!liveLogPaused && websock && websock.readyState === 1) {
    sendWebsocket(JSON.stringify({ command: "getlivelog", boot: liveLogBoot, since: liveLogSeen }));
  }
  clearTimeout(liveLogTimer);
  liveLogTimer = setTimeout(pollLiveLog, 2000);
}

function liveLogAppend(text, cls) {
  var box = document.getElementById("livelogbox");
  if (!box) return;
  var row = document.createElement("div");
  row.textContent = text; // text, never HTML: log lines can hold user names
  if (cls) row.className = cls;
  box.appendChild(row);
  while (box.childNodes.length > LIVELOG_MAX_LINES) box.removeChild(box.firstChild);
}

function receiveLiveLog(obj) {
  var box = document.getElementById("livelogbox");
  if (!box || liveLogPaused) return;
  if (obj.boot !== liveLogBoot) {
    if (liveLogBoot !== 0) liveLogAppend("--- device restarted ---", "text-danger");
    liveLogBoot = obj.boot;
  }
  obj.list.forEach(function(line) {
    var s = Math.floor(line.t / 1000);
    var stamp = pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor(s / 60) % 60) + ":" + pad2(s % 60);
    var cls = /^(WARN|ERRO)/.test(line.m) || /stalled/.test(line.m) ? "text-danger" : "";
    liveLogAppend(stamp + "  " + line.m, cls);
  });
  liveLogSeen = obj.seq;
  document.getElementById("livelogstatus").textContent = "Device free memory " + obj.heap + " bytes, largest block " + obj.maxblock + " bytes. Times are device uptime.";
  if (document.getElementById("livelogscroll").checked) box.scrollTop = box.scrollHeight;
  if (obj.more) { // more waiting on the device: do not sit out the whole interval
    clearTimeout(liveLogTimer);
    liveLogTimer = setTimeout(pollLiveLog, 150);
  }
}

function toggleLiveLog() {
  liveLogPaused = !liveLogPaused;
  document.querySelector("#livelogpause span").textContent = liveLogPaused ? "Resume" : "Pause";
  if (!liveLogPaused) pollLiveLog();
}

function clearLiveLog() {
  var box = document.getElementById("livelogbox");
  if (box) box.innerHTML = "";
}

function rebootDevice() {
  if (confirm("Reboot the device now? Unsaved changes are lost.")) restartESP();
}

function restartESP() {
  inProgress("restart");
}

function socketMessageListener(evt) {
  var obj = JSON.parse(evt.data);
  if (obj.hasOwnProperty("command")) {
    switch (obj.command) {
      case "livelog":
        receiveLiveLog(obj);
        break;
      case "status":
        ajaxobj = obj;
        getContent("#statuscontent");
        break;
      case "userlist":
        if (isStalePage(obj)) break;
        haspages = obj.haspages;
        if (haspages === 0) {
          if (!backupstarted) {
            document.getElementById("loading-img").style.display = "none";
            initUserTable();
            $(".footable-show").click();
            $(".fooicon-remove").click();
          }
          break;
        }
        builddata(obj);
        break;
      case "logpage":
        receiveLogPage(obj);
        break;
      case "listfiles":
        haspages = obj.haspages;
        if (haspages === 0) {
            document.getElementById("loading-img").style.display = "none";
            initFileListTable();
            break;
          }
          builddata(obj);
          break;
      case "gettime":
        utcSeconds = obj.epoch;
        deviceTimeInfo = obj;
        updateSidebarClock(obj);
        deviceTime();
        break;
      case "piccscan":
        listSCAN(obj);
        break;
      case "ssidlist":
        listSSID(obj);
        break;
      case "configfile":
        config = obj;
        if (!('wifipin' in config.hardware)) config.hardware.wifipin = 255;
        if (!('doorstatpin' in config.hardware)) config.hardware.doorstatpin = 255;
        if (!('maxOpenDoorTime' in config.hardware)) config.hardware.maxOpenDoorTime = 0;
        if (!('doorbellpin' in config.hardware)) config.hardware.doorbellpin = 255;
        if (!('accessdeniedpin' in config.hardware)) config.hardware.accessdeniedpin = 255;
        if (!('accessgrantedpin' in config.hardware)) config.hardware.accessgrantedpin = 255;
        if (!('openlockpin' in config.hardware)) config.hardware.openlockpin = 255;
        if (!('beeperpin' in config.hardware)) config.hardware.beeperpin = 255;
        if (!('ledwaitingpin' in config.hardware)) config.hardware.ledwaitingpin = 255;
        if (!('ltype' in config.hardware)) config.hardware.ltype = 0;
        if (!('useridstoragemode' in config.hardware)) config.hardware.useridstoragemode = "hexadecimal";
        if (!('removeparitybits' in config.hardware)) config.hardware.removeparitybits = true;
        if ('numrelays' in config.hardware) numRelays = config.hardware["numrelays"]; else config.hardware["numrelays"] = numRelays;
        configSaved = JSON.parse(JSON.stringify(config));
        break;
      default:
        break;
    }
  }
  if (obj.hasOwnProperty("resultof")) {
    websocketMessagesToRetry.shift();
    if (isStalePage(obj)) return;
    if (obj.result === false && retryListPage(obj.resultof)) return;
    switch (obj.resultof) {
      case "configlive":
        configSaved = JSON.parse(JSON.stringify(config));
        $("#revcommit").modal("hide");
        $("#commit").fadeOut(200, function() {
          $(this).css("background", "#dff0d8").html("<h6>Saved and applied, no restart needed.</h6>").fadeIn(300).delay(4000).fadeOut(800);
        });
        break;
      case "latestlog":
        if (obj.result === false) {
          logdata = [];
          initLatestLogTable();
          document.getElementById("loading-img").style.display = "none";
        }
        break;
      case "userlist":
        if (page < haspages && obj.result === true) {
          getnextpage("userlist");
        } else if (page === haspages) {
          if (!backupstarted) {
            initUserTable();
            document.getElementById("loading-img").style.display = "none";

            $(".footable-show").click();
            $(".fooicon-remove").click();
          } else {
            file.type = "esp-rfid-userbackup";
            file.version = "v0.6";
            file.list = data;
            piccBackup(file);
          }
          break;
        }
        break;
      case "listfiles":
        if (page < haspages && obj.result === true) {
          getnextpage("listfiles");
        } else if (page === haspages) {
          initFileListTable();
          document.getElementById("loading-img").style.display = "none";
        }
        break;
      case "logfileMaintenance":
        if (obj.result === false) 
        {
          if (obj.hasOwnProperty("message"))
          {
            alert (obj.message);
          } else 
          {
            alert ("Operation failed")
          }
        } else
        {
          $("#logmaintenance").click();
        }
        break;
      case "userfile":
        if (restorestarted) {
          if (!completed && obj.result === true) {
            restore1by1(slot, recordstorestore, data);
          }
        }
        break;
      default:
        break;
    }
  }
}

function clearevent() {
  if (confirm('Deleting the Event log file can not be undone - delete ?')) {
    sendWebsocket("{\"command\":\"clearevent\"}");
    $("#eventlog").click();
  }
}

function saveLogfile(obj,anchorElement,filename) {
  var dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(obj, null, 2));
  var dlAnchorElem = document.getElementById(anchorElement);
  dlAnchorElem.setAttribute("href", dataStr);
  dlAnchorElem.setAttribute("download", filename);
  dlAnchorElem.click();
}

function saveevent() {
  downloadEntireLog("event");
}

function savelatest() {
  downloadEntireLog("latest");
}

function clearlatest() {
  if (confirm('Deleting the Access log file can not be undone - delete ?')) {
    sendWebsocket("{\"command\":\"clearlatest\"}");
    $("#latestlog").click();
  }
}

function changeRelayNumber(){
  numRelays = $("#numrlys :selected").val();

  // downstream config compatibility

  config.hardware["numrelays"] = numRelays; 

  // add the missing form elements

  updateRelayForm();
  updateUserModalForm();
}

function updateRelayForm() {
  for (var i = 2; i <= maxNumRelays; i++) {
    // downstream compatibility
    if (!(config.hardware.hasOwnProperty("relay" + i))) {
      var relayJson =
      { 
        "rtype": 1,
        "ltype": 0,
        "rpin": 4,
        "rtime": 400,
      };
      config.hardware["relay" + i] = relayJson; 
    }

    var relayForm = $("#relayform");
    var relayparent= $("#relayformparent");
    if (i<= numRelays) {
      var existingRelayForm = document.getElementById("relayform" + i);
      if (!(existingRelayForm)) {
        var relayFormClone = relayForm.clone(true);
        var cloneObj = relayFormClone[0];
        relayFormClone.attr('id', 'relayform' + i);

        var str = cloneObj.innerHTML;
        str=str.replace("Relay 1 Settings","Relay "+i + " settings");
        str=str.replace ("gpiorly","gpiorly" +i);
        str=str.replace ("lockType","lockType" +i);
        str=str.replace ("typerly","typerly" +i);
        str=str.replace ("doorname","doorname" +i);
        str=str.replace ("handleLock(1)","handleLock(" +i+")");
        str=str.replace ("testRelay(1)","testRelay(" +i+")");
        str=str.replace ("activateTimeForm","activateTimeForm"+i);
        cloneObj.innerHTML=str.replace ("delay","delay" +i);
        relayparent[0].appendChild(relayFormClone[0]);
      }
      handleLock(i);
    } else {
      var removeRelayForm = document.getElementById("relayform" + i);
      if (removeRelayForm) {
        relayparent[0].removeChild(removeRelayForm);
      }
    }
  }
}

function updateUserModalForm(){
  if(config.hardware.doorname) {
    $("#useracctype label").text("Access to " + config.hardware.doorname);
  }

  for (var i=2; i<= maxNumRelays; i++) {
    var accTypeForm = $("#useracctype");
    var accParent= $("#usermodalbody");
    if (i<= numRelays) 
    {
      var existingaccTypeForm = document.getElementById("useracctype" + i);
      if (!(existingaccTypeForm))
      {
        var accTypeFormClone = accTypeForm.clone(true);
        var cloneObj = accTypeFormClone[0];
        accTypeFormClone.attr("id", "useracctype" + i);

        var str = cloneObj.innerHTML;
        str=str.replace(/acctype/g, "acctype"+i);
        str=str.replace("Access Type Relay 1", "Access Type Relay "+i);
        str=str.replace ("<option value=\"99\">Admin</option>", "");
        cloneObj.innerHTML=str;
        accParent[0].appendChild(cloneObj);
        var rname = config.hardware["relay"+i]?.doorname || "Relay "+i;
        $("#useracctype"+i+" label").text("Access to " + rname);
      }
    } else {
      var removeAccForm = document.getElementById("useracctype" + i);
      if (removeAccForm)
      {
        accParent[0].removeChild(removeAccForm);
      }
    }
  }
}

function compareDestroy() {
  if (config.general.hostnm === document.getElementById("compare").value) {
    $("#destroybtn").prop("disabled", false);
  } else {
    $("#destroybtn").prop("disabled", true);
  }
}

function destroy() {
  inProgress("destroy");
}

$("#dismiss, .overlay").on("click", function() {
  $("#sidebar").removeClass("active");
  $(".overlay").fadeOut();
});

$("#sidebarCollapse").on("click", function() {
  $("#sidebar").addClass("active");
  $(".overlay").fadeIn();
  $(".collapse.in").toggleClass("in");
  $("a[aria-expanded=true]").attr("aria-expanded", "false");
});

$("#status").click(function() {
  sendWebsocket("{\"command\":\"status\"}");
  return false;
});

$("#network").on("click", (function() {
  getContent("#networkcontent");
  return false;
}));
$("#hardware").click(function() {
  getContent("#hardwarecontent");
  return false;
});
$("#general").click(function() {
  getContent("#generalcontent");
  return false;
});
$("#mqtt").click(function() {
  getContent("#mqttcontent");
  return false;
});
$("#ntp").click(function() {
  getContent("#ntpcontent");
  return false;
});
$("#users").click(function() {
  getContent("#userscontent");
});
$("#livelog").click(function() {
  getContent("#livelogcontent");
  return false;
});
$("#latestlog").click(function() {
  theCurrentLogFile="/latestlog.json";
  getContent("#logcontent");
  return false;
});
$("#backup").click(function() {
  getContent("#backupcontent");
  return false;
});
$("#reset").click(function() {
  $("#destroy").modal("show");
  return false;
});
$("#eventlog").click(function() {
  theCurrentLogFile = "/eventlog.json";
  getContent("#eventcontent");
  return false;
});
$("#logmaintenance").click(function() {
  getContent("#logmaintenancecontent");
  return false;
});
$(".noimp").on("click", function() {
  $("#noimp").modal("show");
});

window.FooTable.MyFiltering = window.FooTable.Filtering.extend({
  construct: function(instance) {
    this._super(instance);
    this.acctypes = ACC_TYPES.map(function(t) { return String(t[0]); });
    this.acctypesstr = ACC_TYPES.map(function(t) { return t[1]; });
    this.def = config.hardware.doorname ? "Access to " + config.hardware.doorname : "Access Type";
    this.$acctype = null;
  },
  $create: function() {
    this._super();
    var self = this,
      $formgrp = $("<div/>", {
        "class": "form-group"
      })
      .append($("<label/>", {
        "class": "sr-only",
        text: "Status"
      }))
      .prependTo(self.$form);

    self.$acctype = $("<select/>", {
        "class": "form-control"
      })
      .on("change", {
        self: self
      }, self._onStatusDropdownChanged)
      .append($("<option/>", {
        text: self.def
      }))
      .appendTo($formgrp);

    $.each(self.acctypes, function(i, acctype) {
      self.$acctype.append($("<option/>").text(self.acctypesstr[i]).val(self.acctypes[i]));
    });
  },
  _onStatusDropdownChanged: function(e) {
    var self = e.data.self,
      selected = $(this).val();
    if (selected !== self.def) {
      self.addFilter("acctype", selected, ["acctype"]);
    } else {
      self.removeFilter("acctype");
    }
    self.filter();
  },
  draw: function() {
    this._super();
    var acctype = this.find("acctype");
    if (acctype instanceof window.FooTable.Filter) {
      this.$acctype.val(acctype.query.val());
    } else {
      this.$acctype.val(this.def);
    }
  }
});

var xDown = null;
var yDown = null;

function handleTouchStart(evt) {
  xDown = evt.touches[0].clientX;
  yDown = evt.touches[0].clientY;
}

function handleTouchMove(evt) {
  if (!xDown || !yDown) {
    return;
  }

  var xUp = evt.touches[0].clientX;
  var yUp = evt.touches[0].clientY;

  var xDiff = xDown - xUp;
  var yDiff = yDown - yUp;

  if (Math.abs(xDiff) > Math.abs(yDiff)) { /*most significant*/
    if (xDiff > 0) {
      $("#dismiss").click();
    } else {
      $("#sidebarCollapse").click();
      /* right swipe */
    }
  } else {
    if (yDiff > 0) {
      /* up swipe */
    } else {
      /* down swipe */
    }
  }
  /* reset values */
  xDown = null;
  yDown = null;
}

function logout() {
  jQuery.ajax({
      type: "GET",
      url: "/login",
      async: false,
      username: "logmeout",
      password: "logmeout",
    })
    .done(function() {
      // If we don"t get an error, we actually got an error as we expect an 401!
    })
    .fail(function() {
      // We expect to get an 401 Unauthorized error! In this case we are successfully
      // logged out and we redirect the user.
      document.location = "index.html";
    });
  return false;
}

function wsConnectionActive() {
  wsConnectionPresent = true;
  $("#ws-connection-status").slideUp();
  if (!gotInitialData) {
    sendWebsocket("{\"command\":\"status\"}");
    sendWebsocket("{\"command\":\"getconf\"}");
    gotInitialData = true;
  }
}

function wsConnectionClosed() {
  wsConnectionPresent = false;
  $("#ws-connection-status").slideDown();
  connectWS();
}

function keepWSConnectionOpen() {
  if (!wsConnectionPresent) {
    setTimeout(connectWS, 5000);
  }
}

function connectWS() {
  if(wsConnectionPresent) {
    return;
  }

  if (window.location.protocol === "https:") {
    wsUri = "wss://" + window.location.hostname + ":" + window.location.port + "/ws";
  } else if (window.location.protocol === "file:" ||
      ["0.0.0.0", "localhost", "127.0.0.1"].includes(window.location.hostname)) {
    wsUri = "ws://localhost:8080/ws";
  }
  websock = new WebSocket(wsUri);
  websock.addEventListener("message", socketMessageListener);

  websock.onopen = function(evt) {
    wsConnectionActive();
  };

  websock.onclose = function(evt) {
    wsConnectionClosed();
  };

  keepWSConnectionOpen();
}

function upload() {
  formData.append("bin", $("#binform")[0].files[0]);
  inProgress("upload");
}

function login() {
  if (document.getElementById("password").value === "neo") {
    $("#signin").modal("hide");
    connectWS();
  } else {
    var username = "admin";
    var password = document.getElementById("password").value;
    var url = "/login";
    var xhr = new XMLHttpRequest();
    xhr.open("get", url, true, username, password);
    xhr.onload = function(e) {
      if (xhr.readyState === 4) {
        if (xhr.status === 200) {
          $("#signin").modal("hide");
          connectWS();
        } else {
          alert("Incorrect password!");
        }
      }
    };
    xhr.send(null);
  }
}

function getLatestReleaseInfo() {

  $.getJSON("https://api.github.com/repos/esprfid/esp-rfid/releases/latest").done(function(release) {
    var asset = release.assets[0];
    var downloadCount = 0;
    for (var i = 0; i < release.assets.length; i++) {
      downloadCount += release.assets[i].download_count;
    }
    var oneHour = 60 * 60 * 1000;
    var oneDay = 24 * oneHour;
    var dateDiff = new Date() - new Date(release.published_at);
    var timeAgo;
    if (dateDiff < oneDay) {
      timeAgo = (dateDiff / oneHour).toFixed(1) + " hours ago";
    } else {
      timeAgo = (dateDiff / oneDay).toFixed(1) + " days ago";
    }

    var releaseInfo = release.name + " was updated " + timeAgo + " and downloaded " + downloadCount.toLocaleString() + " times.";
    $("#downloadupdate").attr("href", asset.browser_download_url);
    $("#releasehead").text(releaseInfo);
    $("#releasebody").text(release.body);
    $("#releaseinfo").fadeIn("slow");
    $("#versionhead").text(version);
  }).error(function() {
    $("#onlineupdate").html("<h5>Couldn't get release info. Are you connected to the Internet?</h5>");
  });
}

$("#update").on("shown.bs.modal", function(e) {
  getLatestReleaseInfo();
});

function allowUpload() {
  $("#upbtn").prop("disabled", false);
}

function start() {
  esprfidcontent = document.createElement("div");
  esprfidcontent.id = "mastercontent";
  esprfidcontent.style.display = "none";
  document.body.appendChild(esprfidcontent);
  $("#signin").on("shown.bs.modal", function() {
    $("#password").focus().select();
  });
  $("#mastercontent").load("esprfid.htm", function(responseTxt, statusTxt, xhr) {
    if (statusTxt === "success") {
      $("#signin").modal({
        backdrop: "static",
        keyboard: false
      });
      $("[data-toggle=\"popover\"]").popover({
        container: "body"
      });

    }
  });
}

document.addEventListener("touchstart", handleTouchStart, false);
document.addEventListener("touchmove", handleTouchMove, false);
