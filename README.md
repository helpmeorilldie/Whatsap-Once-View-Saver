<div align="center">

# ⚡ WhatsApp View Once Saver

### A Telegram-connected WhatsApp media management project

<p>
  <img src="https://img.shields.io/badge/Node.js-JavaScript-green?style=for-the-badge&logo=node.js" alt="Node.js">
  <img src="https://img.shields.io/badge/Telegram-Bot-blue?style=for-the-badge&logo=telegram" alt="Telegram">
  <img src="https://img.shields.io/badge/Database-SQLite-blue?style=for-the-badge&logo=sqlite" alt="SQLite">
  <img src="https://img.shields.io/badge/License-ISC-orange?style=for-the-badge" alt="License">
</p>

**A Node.js project integrating WhatsApp connectivity, Telegram bot functionality, and a lightweight web dashboard.**

[Repository](https://github.com/helpmeorilldie/Whatsap-Once-View-Saver) · Issues · Contributions

</div>

---

## 📖 Table of Contents

- [About the Project](#-about-the-project)
- [Features](#-features)
- [Technology Stack](#-technology-stack)
- [Project Architecture](#-project-architecture)
- [System Flowchart](#-system-flowchart)
- [Dashboard](#-dashboard)
- [Project Structure](#-project-structure)
- [Configuration](#-configuration)
- [Database](#-database)
- [Security and Privacy](#-security-and-privacy)
- [Troubleshooting](#-troubleshooting)
- [Contributing](#-contributing)
- [License](#-license)
- [Disclaimer](#-disclaimer)

---

## 🌟 About the Project

**WhatsApp View Once Saver** is a JavaScript-based project designed around WhatsApp connectivity and Telegram bot integration.

The project combines several technologies into one application:

- WhatsApp connectivity through Baileys.
- Telegram bot integration.
- Web-based dashboard.
- SQLite database support.
- Environment-based configuration.
- Runtime statistics and monitoring.

The repository contains a Node.js backend and a lightweight HTML dashboard.

### 🎯 Project Goals

1. Integrate messaging services into a unified application.
2. Provide a convenient Telegram-based interface.
3. Display application statistics through a web dashboard.
4. Maintain a structured backend.
5. Encourage responsible media management and privacy protection.

---

## ✨ Features

| Feature | Description |
|---|---|
| WhatsApp Integration | WhatsApp connectivity using Baileys |
| Telegram Integration | Telegram bot functionality |
| Web Dashboard | Browser-based application interface |
| Statistics | Displays application usage statistics |
| SQLite Support | Local database integration |
| Environment Configuration | Supports environment-based settings |
| Uptime Monitoring | Displays application uptime |
| Responsive Interface | Supports different screen sizes |
| Theme Support | Adapts to system light/dark preferences |

### 📊 Dashboard Statistics

The existing dashboard displays:

- Total users
- Currently linked WhatsApp accounts
- Daily activity
- Total activity
- Application uptime
- Daily usage limit

Statistics are retrieved from the application's `/api/stats` endpoint.

---

## 🛠️ Technology Stack

### Backend

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Baileys | WhatsApp connectivity library |
| Telegraf | Telegram bot framework |
| node-telegram-bot-api | Telegram bot integration |
| dotenv | Environment configuration |
| Axios | HTTP requests |
| better-sqlite3 | SQLite database |
| Pino | Logging |

### Frontend

| Technology | Purpose |
|---|---|
| HTML5 | Dashboard structure |
| CSS3 | Styling and responsive layout |
| JavaScript | Dynamic dashboard updates |

### Database

**SQLite**

Used for local database functionality.

---

## 🏗️ Project Architecture

The application is organized around three primary components.

```mermaid
flowchart TD
    A["👤 User"] --> B["Telegram Interface"]
    B --> C["Node.js Backend"]

    C --> D["Application Logic"]
    D --> E["WhatsApp Integration"]
    D --> F["Database Layer"]
    D --> G["Statistics API"]

    G --> H["Web Dashboard"]
    F --> C
    E --> C
```

### Component Responsibilities

**1. Telegram Interface**

Provides the messaging interface through which users interact with the application.

**2. Node.js Backend**

Coordinates application components, configuration, and integrations.

**3. Web Dashboard**

Displays application information and runtime statistics.

---

## 🔄 System Flowchart

The following diagram represents the application's high-level architecture.

```mermaid
flowchart TD
    START([Application Starts])

    START --> CONFIG[Load Configuration]
    CONFIG --> DB[Initialize Database]

    DB --> BACKEND[Initialize Backend Services]

    BACKEND --> TELEGRAM[Initialize Telegram Integration]
    BACKEND --> WHATSAPP[Initialize WhatsApp Integration]
    BACKEND --> WEB[Initialize Web Dashboard]

    TELEGRAM --> READY[Application Ready]
    WHATSAPP --> READY
    WEB --> READY

    READY --> MONITOR[Monitor Application]

    MONITOR --> STATS[Update Runtime Statistics]
    STATS --> MONITOR

    MONITOR --> STOP([Application Shutdown])
```

---

## 📊 Dashboard

The project includes a standalone HTML dashboard.

### Dashboard Components

| Component | Description |
|---|---|
| Header | Application title and introduction |
| Telegram Button | Bot entry point when configured |
| Statistics Cards | Displays runtime statistics |
| Uptime | Displays running duration |
| Daily Limit | Shows configured daily limit |
| Responsive Layout | Adapts to different devices |

### Dashboard Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser
    participant S as Node.js Server
    participant A as Statistics API

    U->>B: Open Dashboard
    B->>S: Request Dashboard
    S-->>B: Return HTML

    B->>A: Request /api/stats
    A-->>B: Return Statistics

    B->>U: Display Dashboard

    loop Every 15 Seconds
        B->>A: Refresh Statistics
        A-->>B: Updated Data
        B->>U: Refresh Display
    end
```

---

## 📁 Project Structure

Current repository structure:

```text
Whatsap-Once-View-Saver/
│
├── 📄 index.js
│   └── Main application backend
│
├── 🌐 index.html
│   └── Web dashboard
│
├── 📦 package.json
│   └── Project metadata and dependencies
│
├── 🔐 .env
│   └── Environment configuration
│
└── 📖 README.md
    └── Project documentation
```

**Important:** Keep `.env` out of version control. If it contains credentials that have already been committed, rotate those credentials.

---

## ⚙️ Configuration

The application uses environment-based configuration.

Keep private configuration values outside publicly accessible source files.

Example configuration template:

```env
# Telegram configuration
BOT_TOKEN=your_private_bot_token

# Application configuration
PORT=3000

# Database configuration
DATABASE_PATH=./database.sqlite
```

This is an illustrative template, not a verified list of the environment variables consumed by the current backend. Check the source code before configuring deployment.

**Never publish:**

- Bot tokens
- Authentication credentials
- Session information
- Private API keys
- Personal account information

---

## 🗄️ Database

The project includes `better-sqlite3` for SQLite integration.

SQLite provides:

- Local database storage.
- Structured records.
- Persistent application data.
- Lightweight database management.

The actual database schema should be documented alongside the database initialization code.

---

## 🔒 Security and Privacy

Privacy should be a core part of any messaging integration.

### Security Recommendations

- Never expose authentication credentials.
- Keep environment files private.
- Restrict access to administrative functions.
- Protect Telegram bot tokens.
- Avoid logging sensitive user information.
- Secure database files and backups.
- Regularly review dependencies.
- Use HTTPS when deploying publicly.

### Media Privacy

WhatsApp's View Once feature is designed to provide additional privacy for disappearing media.

This project should only be used in ways that respect the sender's consent and applicable platform rules.

Do not redistribute private media or attempt to circumvent another person's privacy expectations.

---

## 🐛 Troubleshooting

| Problem | Possible Explanation |
|---|---|
| Dashboard statistics unavailable | Backend or statistics endpoint unavailable |
| Telegram integration unavailable | Configuration or connectivity issue |
| WhatsApp connection unavailable | Authentication or connectivity issue |
| Database error | Database permissions or initialization issue |
| Missing configuration | Environment variables not configured |
| Application stops unexpectedly | Runtime error or dependency issue |

For debugging:

1. Review application logs.
2. Check configuration values.
3. Verify database availability.
4. Check network connectivity.
5. Review dependency compatibility.

---

## 🤝 Contributing

Contributions are welcome!

If you want to improve this project:

1. Fork the repository.
2. Create a separate development branch.
3. Make your changes.
4. Test your changes.
5. Submit a pull request with a clear explanation.

### Contribution Guidelines

- Keep code readable.
- Follow existing coding conventions.
- Document new features.
- Avoid committing secrets.
- Respect user privacy.
- Include relevant testing.

---

## 🗺️ Future Improvements

Potential improvements include:

- [ ] Improved dashboard design.
- [ ] Better error reporting.
- [ ] More detailed application monitoring.
- [ ] Improved database management.
- [ ] Automated testing.
- [ ] Better configuration validation.
- [ ] Enhanced access controls.
- [ ] Privacy-focused media management.
- [ ] Improved documentation.

---

## 📜 License

This repository currently declares the **ISC License** in its `package.json`.

Refer to the repository's license file for the complete licensing terms.

---

## ⚠️ Disclaimer

This project is an independent, community-developed software project.

- Not affiliated with WhatsApp or Meta.
- Not affiliated with Telegram.
- WhatsApp and Telegram are trademarks of their respective owners.
- Users are responsible for respecting privacy, consent, applicable laws, and platform terms.
- The project is provided without guarantees of uninterrupted operation.

---

<div align="center">

### 💙 Built with JavaScript

**Thanks for visiting this repository!**

If you find the project interesting, consider contributing improvements and documentation.

⭐ Star the repository if you appreciate the development work.

</div>
