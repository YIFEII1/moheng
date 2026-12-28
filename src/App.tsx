import { Navigate, Route, Routes } from "react-router";
import { Toaster } from "sonner";
import "./App.css";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import StudioShell from "./components/studio/StudioShell";
import DashboardPage from "./pages/studio/DashboardPage";
import ResearchListPage from "./pages/studio/ResearchListPage";
import ResearchDetailPage from "./pages/studio/ResearchDetailPage";
import NovelWorkspace from "./pages/studio/NovelWorkspace";
import NovelOverviewPage from "./pages/studio/NovelOverviewPage";
import CharactersPage from "./pages/studio/CharactersPage";
import WorldPage from "./pages/studio/WorldPage";
import PlotPage from "./pages/studio/PlotPage";
import ChaptersPage from "./pages/studio/ChaptersPage";
import CanonPage from "./pages/studio/CanonPage";
import VisualsPage from "./pages/studio/VisualsPage";
import ExportPage from "./pages/studio/ExportPage";
import TasksPage from "./pages/studio/TasksPage";
import SettingsPage from "./pages/studio/SettingsPage";
import AnimeProjectsPage from "./pages/studio/AnimeProjectsPage";
import AnimeProjectPage from "./pages/studio/AnimeProjectPage";

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<StudioShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="research" element={<ResearchListPage />} />
          <Route path="anime" element={<AnimeProjectsPage />} />
          <Route path="anime/:id" element={<AnimeProjectPage />} />
          <Route path="research/:id" element={<ResearchDetailPage />} />
          <Route path="novels/:id" element={<NovelWorkspace />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<NovelOverviewPage />} />
            <Route path="characters" element={<CharactersPage />} />
            <Route path="world" element={<WorldPage />} />
            <Route path="plot" element={<PlotPage />} />
            <Route path="chapters" element={<ChaptersPage />} />
            <Route path="canon" element={<CanonPage />} />
            <Route path="visuals" element={<VisualsPage />} />
            <Route path="export" element={<ExportPage />} />
          </Route>
          <Route path="tasks" element={<TasksPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <Toaster position="top-center" closeButton toastOptions={{ className: "font-sans" }} />
    </>
  );
}
