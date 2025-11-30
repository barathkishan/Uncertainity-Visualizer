# CodeRunner - Real-time Code Execution Platform

A code execution platform with Monaco Editor, real-time visualization through WebSockets, and Google OAuth authentication.

## Features

- **Monaco Editor** - Professional code editing with syntax highlighting
- **Multi-Worker Execution** - Configure parallel workers for distributed code execution
- **Real-time WebSockets** - Live streaming of execution results
- **Live Visualization** - Beautiful real-time graphs and charts
- **Google OAuth** - Secure authentication

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Tailwind CSS
- **Editor**: Monaco Editor
- **Charts**: Recharts
- **Animations**: Anime.js
- **Database**: PostgreSQL (to be connected)
- **Deployment**: Vercel (frontend), Railway/Render (backend)

## Local Development

### Prerequisites

- Node.js 18+ and npm
- PostgreSQL (for backend - to be set up)

### Getting Started

1. **Clone the repository**
   ```bash
   git clone <YOUR_GIT_URL>
   cd <YOUR_PROJECT_NAME>
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the development server**
   ```bash
   npm run dev
   ```

4. **Open your browser**
   Navigate to `http://localhost:8080`

### Backend Setup (To be implemented)

The backend will handle:
- Code execution in sandboxed environments
- WebSocket connections for real-time data streaming
- PostgreSQL database for storing execution history
- Google OAuth integration

#### Environment Variables (for production)

```env
# Backend
DATABASE_URL=postgresql://...
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

# Frontend
VITE_API_URL=http://localhost:3001
VITE_WS_URL=ws://localhost:3001/ws
```

## Project Structure

```
src/
├── components/
│   ├── ui/              # shadcn/ui components
│   ├── FloatingParticles.tsx
│   └── Navbar.tsx
├── pages/
│   ├── Landing.tsx      # Home page
│   ├── Auth.tsx         # Google OAuth login
│   ├── Editor.tsx       # Code editor with parameters
│   └── Visualize.tsx    # Real-time charts
├── hooks/
│   └── use-toast.ts
└── App.tsx
```

## Deployment

### Frontend (Vercel)
1. Connect your GitHub repository to Vercel
2. Deploy with default Vite settings

### Backend (Railway/Render)
1. Set up a Node.js service
2. Connect PostgreSQL database
3. Configure environment variables
4. Deploy WebSocket server

## License

MIT
