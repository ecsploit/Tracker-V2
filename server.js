const express = require('express');
const cors = require('cors');
const useragent = require('useragent');
const Datastore = require('nedb');
const path = require('path');
const { promisify } = require('util');
const util = require('util');

// Node 24+ Compatibility Patch for NeDB
if (!util.isDate) util.isDate = (obj) => Object.prototype.toString.call(obj) === '[object Date]';
if (!util.isRegExp) util.isRegExp = (obj) => Object.prototype.toString.call(obj) === '[object RegExp]';
if (!util.isArray) util.isArray = Array.isArray;

require('dotenv').config();

const app = express();
const port = process.env.PORT || 3000;

// Initialize Databases
const db = new Datastore({
    filename: path.join(__dirname, 'logs.db'),
    autoload: true
});

const clientsDb = new Datastore({
    filename: path.join(__dirname, 'clients.db'),
    autoload: true
});

// Promisify DB methods
const dbInsert = promisify(db.insert.bind(db));
const dbFind = promisify(db.find.bind(db));
const clientsFind = promisify(clientsDb.find.bind(clientsDb));
const clientsUpdate = promisify(clientsDb.update.bind(clientsDb));
const clientsFindOne = promisify(clientsDb.findOne.bind(clientsDb));

// Test Insert on Startup
(async () => {
    try {
        await dbInsert({
            timestamp: new Date().toISOString(),
            type: 'startup',
            message: 'Server started and DB initialized'
        });
        console.log('Database persistence verified (startup log saved).');
    } catch (err) {
        console.error('Database startup verification failed:', err);
    }
})();

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Advanced Logging Middleware
app.use(async (req, res, next) => {
    const agent = useragent.parse(req.headers['user-agent']);
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

    const logEntry = {
        timestamp: new Date().toISOString(),
        ip: ip,
        method: req.method,
        url: req.originalUrl,
        headers: req.headers,
        query: req.query,
        body: req.body,
        userAgent: {
            family: agent.family,
            major: agent.major,
            minor: agent.minor,
            patch: agent.patch,
            os: agent.os.toString(),
            device: agent.device.toString(),
            raw: req.headers['user-agent']
        },
        referrer: req.headers['referer'] || req.headers['referrer'] || 'Direct'
    };

    // We log everything except requests to the dashboard assets to avoid clutter
    if (!req.url.startsWith('/api/') && !req.url.startsWith('/dashboard')) {
        try {
            await dbInsert(logEntry);
            console.log(`[LOG] ${logEntry.timestamp} - ${logEntry.method} ${logEntry.url} from ${logEntry.ip}`);
        } catch (err) {
            console.error('Error saving log:', err);
        }
    }

    next();
});

// API Routes for Dashboard
app.get('/api/logs', async (req, res) => {
    try {
        const logs = await dbFind({});
        console.log(`[API] Fetched ${logs ? logs.length : 0} logs from DB.`);
        if (!logs) throw new Error('DB returned null/undefined logs');

        // Ensure all logs have timestamps before sorting
        const sortedLogs = logs
            .filter(l => l.timestamp)
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, 100);
        res.json(sortedLogs);
    } catch (err) {
        console.error('Fetch logs error:', err);
        res.status(500).json({ error: 'Failed to fetch logs', details: err.message });
    }
});

app.get('/api/stats', async (req, res) => {
    try {
        const logs = await dbFind({});
        const clients = await clientsFind({});

        const now = new Date();
        const onlineThreshold = 30 * 1000; // 30 seconds
        const onlineClients = clients.filter(c => (now - new Date(c.lastSeen)) < onlineThreshold);

        const stats = {
            totalRequests: logs.length,
            uniqueClients: clients.length,
            onlineClients: onlineClients.length,
            topIPs: {},
            topURLs: {},
            browsers: {},
            os: {},
            hourlyTraffic: {}
        };

        logs.forEach(log => {
            stats.topIPs[log.ip] = (stats.topIPs[log.ip] || 0) + 1;
            stats.topURLs[log.url] = (stats.topURLs[log.url] || 0) + 1;
            if (log.userAgent) {
                stats.browsers[log.userAgent.family] = (stats.browsers[log.userAgent.family] || 0) + 1;
                stats.os[log.userAgent.os] = (stats.os[log.userAgent.os] || 0) + 1;
            }

            // Hourly traffic for charts
            if (log.timestamp) {
                const hour = new Date(log.timestamp).getHours();
                stats.hourlyTraffic[hour] = (stats.hourlyTraffic[hour] || 0) + 1;
            }
        });

        res.json(stats);
    } catch (err) {
        console.error('Fetch stats error:', err);
        res.status(500).json({ error: 'Failed to fetch stats', details: err.message });
    }
});

// Heartbeat Endpoint
app.post('/api/heartbeat', async (req, res) => {
    const { clientId } = req.body;
    if (!clientId) return res.status(400).json({ error: 'ClientId required' });

    const agent = useragent.parse(req.headers['user-agent']);
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

    const clientData = {
        clientId,
        ip,
        userAgent: {
            family: agent.family,
            os: agent.os.toString(),
            device: agent.device.toString()
        },
        lastSeen: new Date().toISOString()
    };

    try {
        await clientsUpdate({ clientId }, { $set: clientData }, { upsert: true });
        res.json({ success: true });
    } catch (err) {
        console.error('Heartbeat error:', err);
        res.status(500).json({ error: 'Failed to record heartbeat' });
    }
});

// Serve Dashboard
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// Catch-all middleware for tracking (replaces wildcard route)
app.use((req, res) => {
    if (req.url.startsWith('/api/') || req.url === '/dashboard') {
        res.status(404).send('Not Found');
        return;
    }

    if (!req.url.includes('.')) {
        res.status(200).send('Tracker Active');
    } else {
        res.status(404).send('Not Found');
    }
});

app.listen(port, () => {
    console.log(`Tracking server running at http://localhost:${port}`);
    console.log(`View dashboard at http://localhost:${port}/dashboard`);
    console.log(`Public URL: https://valid-endless-carbon-aviation.trycloudflare.com`);
});
