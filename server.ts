import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";

const db = new Database("auditor.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS agents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id INTEGER,
    transcript TEXT NOT NULL,
    type TEXT CHECK(type IN ('chat', 'call')) NOT NULL,
    audio_data TEXT,
    mime_type TEXT,
    empathy_score INTEGER,
    resolution_score INTEGER,
    compliance_score INTEGER,
    overall_score INTEGER,
    violations TEXT,
    suggestions TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(agent_id) REFERENCES agents(id)
  );
`);

// Seed initial data if empty
const agentCount = db.prepare("SELECT COUNT(*) as count FROM agents").get() as { count: number };
if (agentCount.count === 0) {
  const insertAgent = db.prepare("INSERT INTO agents (name) VALUES (?)");
  ["Alex Johnson", "Sarah Miller", "David Chen", "Emily Davis"].forEach(name => insertAgent.run(name));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  const PORT = 3000;

  // API Routes
  app.get("/api/agents", (req, res) => {
    const agents = db.prepare("SELECT * FROM agents").all();
    res.json(agents);
  });

  app.get("/api/audits", (req, res) => {
    const audits = db.prepare(`
      SELECT a.*, ag.name as agent_name 
      FROM audits a 
      JOIN agents ag ON a.agent_id = ag.id 
      ORDER BY a.created_at DESC
    `).all();
    res.json(audits);
  });

  app.post("/api/audits", (req, res) => {
    const { agent_id, transcript, type, audio_data, mime_type, empathy_score, resolution_score, compliance_score, overall_score, violations, suggestions } = req.body;
    const info = db.prepare(`
      INSERT INTO audits (agent_id, transcript, type, audio_data, mime_type, empathy_score, resolution_score, compliance_score, overall_score, violations, suggestions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(agent_id, transcript, type, audio_data, mime_type, empathy_score, resolution_score, compliance_score, overall_score, JSON.stringify(violations), suggestions);
    res.json({ id: info.lastInsertRowid });
  });

  app.get("/api/analytics", (req, res) => {
    const stats = db.prepare(`
      SELECT 
        ag.name as agent_name,
        AVG(a.overall_score) as avg_score,
        COUNT(a.id) as total_audits
      FROM agents ag
      LEFT JOIN audits a ON ag.id = a.agent_id
      GROUP BY ag.id
    `).all();
    
    const trend = db.prepare(`
      SELECT 
        strftime('%Y-%m-%d', created_at) as date,
        AVG(overall_score) as avg_score
      FROM audits
      GROUP BY date
      ORDER BY date ASC
      LIMIT 30
    `).all();

    res.json({ stats, trend });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
