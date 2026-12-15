import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import { AppProvider, useApp } from "./context/AppContext.jsx";
import AreaDetail from "./pages/AreaDetail.jsx";
import Feeders from "./pages/Feeders.jsx";
import LiveIoT from "./pages/LiveIoT.jsx";
import Login from "./pages/Login.jsx";
import Model from "./pages/Model.jsx";
import Overview from "./pages/Overview.jsx";
import Plan from "./pages/Plan.jsx";
import "./styles.css";

function App() {
  const { user } = useApp();
  if (user === undefined) return <div className="muted pad">Loading…</div>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="feeders" element={<Feeders />} />
        <Route path="plan" element={<Plan />} />
        <Route path="areas/:id" element={<AreaDetail />} />
        <Route path="live" element={<LiveIoT />} />
        <Route path="model" element={<Model />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider><App /></AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
