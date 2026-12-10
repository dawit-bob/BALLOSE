// Passenger / cPanel "Setup Node.js App" entry point. The API is an ES module with top-level await, so load it dynamically.
import('./dist/server.js').catch((e) => { console.error(e); process.exit(1); });
