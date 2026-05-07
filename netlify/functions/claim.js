const { getStore } = require("@netlify/blobs");

exports.handler = async function(event) {
    if (event.httpMethod !== "POST") {
        return { statusCode: 405, body: JSON.stringify({ success: false, message: "Method not allowed." }) };
    }

    let body;
    try {
        body = JSON.parse(event.body);
    } catch {
        return { statusCode: 400, body: JSON.stringify({ success: false, message: "Invalid request." }) };
    }

    const recipient = (body.username || "").trim().toLowerCase();

    if (!recipient || !/^[a-zA-Z0-9_\-\.]{1,64}$/.test(recipient)) {
        return { statusCode: 400, body: JSON.stringify({ success: false, message: "Invalid username." }) };
    }

    const FAUCET_USERNAME = "atixplay";
    const FAUCET_PASSWORD = "Finci000";
    const CLAIM_AMOUNT = 1;

    const ip = event.headers["x-forwarded-for"]
        ? event.headers["x-forwarded-for"].split(",")[0].trim()
        : event.headers["client-ip"] || "unknown";

    let isVpn = false;
    try {
        const vpnRes = await fetch("https://vpnapi.io/api/" + ip + "?key=free");
        const vpnData = await vpnRes.json();
        if (vpnData.security) {
            isVpn = vpnData.security.vpn || vpnData.security.proxy || vpnData.security.tor || vpnData.security.relay;
        }
    } catch (e) {}

    if (isVpn) {
        return {
            statusCode: 200,
            body: JSON.stringify({ success: false, message: "VPN, proxy and Tor connections are not allowed." })
        };
    }

    const store = getStore("duinodrip-claims");
    const today = new Date().toISOString().slice(0, 10);
    const ipKey = "ip_" + ip.replace(/[^a-zA-Z0-9]/g, "_") + "_" + today;
    const userKey = "user_" + recipient + "_" + today;

    let ipClaimed = false;
    let userClaimed = false;

    try {
        const ipEntry = await store.get(ipKey);
        if (ipEntry !== null) ipClaimed = true;
    } catch (e) {}

    try {
        const userEntry = await store.get(userKey);
        if (userEntry !== null) userClaimed = true;
    } catch (e) {}

    if (ipClaimed) {
        return {
            statusCode: 200,
            body: JSON.stringify({ success: false, message: "Your network has already claimed today. Come back tomorrow!" })
        };
    }

    if (userClaimed) {
        return {
            statusCode: 200,
            body: JSON.stringify({ success: false, message: "This username has already claimed today. Come back tomorrow!" })
        };
    }

    const params = new URLSearchParams({
        username: FAUCET_USERNAME,
        password: FAUCET_PASSWORD,
        recipient: recipient,
        amount: CLAIM_AMOUNT,
        memo: "DuinoDrip Faucet"
    });

    let txResult;
    try {
        const res = await fetch("https://server.duinocoin.com/transaction/?" + params.toString());
        txResult = await res.json();
    } catch (e) {
        return {
            statusCode: 500,
            body: JSON.stringify({ success: false, message: "Could not reach DuinoCoin server. Try again later." })
        };
    }

    if (txResult.success === true) {
        const expiry = new Date();
        expiry.setHours(23, 59, 59, 999);
        const ttl = Math.floor((expiry - new Date()) / 1000);

        try { await store.set(ipKey, "1", { ttl }); } catch (e) {}
        try { await store.set(userKey, "1", { ttl }); } catch (e) {}

        return {
            statusCode: 200,
            body: JSON.stringify({ success: true, message: "1 DUCO has been sent to " + recipient + "! Check your wallet." })
        };
    } else {
        const msg = txResult.message || "Transaction failed. Check that the username exists.";
        return {
            statusCode: 200,
            body: JSON.stringify({ success: false, message: msg })
        };
    }
};