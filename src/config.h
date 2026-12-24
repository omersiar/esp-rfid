struct Config {
    int relayPin[MAX_NUM_RELAYS];
    uint8_t accessdeniedpin = 255;
    uint8_t accessgrantedpin = 255;
    bool accessPointMode = false;
    IPAddress accessPointIp;
    IPAddress accessPointSubnetIp;
    unsigned long activateTime[MAX_NUM_RELAYS];
    unsigned long autoRestartIntervalSeconds = 0;
    unsigned int logRetentionDays = 30; // 0 = keep logs forever
    unsigned int logMaxKB = 64;         // size cap per log file in KB, 0 = no cap
    unsigned long beeperInterval = 0;
    unsigned long beeperOffTime = 0;
    uint8_t beeperpin = 255;
    byte bssid[6] = {0, 0, 0, 0, 0, 0};
    char *deviceHostname = NULL;
    bool dhcpEnabled = true;
    IPAddress dnsIp;
    uint8_t doorbellpin = 255;
    char *doorName[MAX_NUM_RELAYS];
    uint8_t doorstatpin = 255;
    bool fallbackMode = false;
    IPAddress gatewayIp;
    char *httpPass = NULL;
    IPAddress ipAddress;
    uint8_t ledwaitingpin = 255;
    int lockType[MAX_NUM_RELAYS];
    uint8_t maxOpenDoorTime = 0;
    bool mqttAutoTopic = false;
    bool mqttEnabled = false;
    bool mqttEvents = false;	  // Sends events over MQTT disables SPIFFS file logging
    bool mqttHA = false; // Sends events over simple MQTT topics and AutoDiscovery
    char *mqttHost = NULL;
    unsigned long mqttInterval = 180; // Add to GUI & json config
    char *mqttPass = NULL;
    int mqttPort;
    char *mqttTopic = NULL;
    char *mqttUser = NULL;
    bool networkHidden = false;
    char *ntpServer = NULL;
	int ntpInterval = 0;
	bool ntpRequireConfirm = false; // timed roles stay closed on a restored clock until NTP or the browser confirms it
    int numRelays = 1;
    char *openingHours[7];
    uint32_t courierHours[7];  // bit h set = hour h open, one entry per weekday starting Monday
    uint32_t residentHours[7];
    uint8_t openlockpin = 255;
    bool pinCodeRequested = false;
    bool pinCodeOnly = false;
    bool wiegandReadHex = true;
    bool present = false;
    int readertype;
    int relayType[MAX_NUM_RELAYS];
    bool removeParityBits = true;
    IPAddress subnetIp;
    const char *ssid;
    char *tzInfo = (char *)"";
    const char *wifiApIp = NULL;
    const char *wifiApSubnet = NULL;
	uint8_t wifipin = 255;
    const char *wifiPassword = NULL;
    unsigned long wifiTimeout = 0;
};
