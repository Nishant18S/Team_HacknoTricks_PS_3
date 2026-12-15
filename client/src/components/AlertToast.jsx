import { useEffect, useState } from "react";
import { socket } from "../socket.js";

/** Shows IoT imbalance alerts on any page. */
export default function AlertToast() {
  const [alerts, setAlerts] = useState([]);
  useEffect(() => {
    const on = (a) => setAlerts((xs) => [{ ...a, key: Date.now() }, ...xs].slice(0, 3));
    socket.on("alert", on);
    return () => socket.off("alert", on);
  }, []);
  return (
    <div className="toasts">
      {alerts.map((a) => (
        <div key={a.key} className="toast" role="alert">
          <strong>Possible theft: {a.node}</strong>
          <div>{a.message}</div>
          <button className="link" onClick={() => setAlerts((xs) => xs.filter((x) => x.key !== a.key))}>Dismiss</button>
        </div>
      ))}
    </div>
  );
}
