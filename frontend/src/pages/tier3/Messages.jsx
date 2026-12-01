import React, { useEffect, useState } from "react";
import { FiMapPin } from "react-icons/fi";
import StaffMessagesApp from "../../components/shared/StaffMessagesApp";

export default function Tier3Messages() {
  const [userLocation, setUserLocation] = useState("");

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    setUserLocation(user.location_name || "Location Not Set");
  }, []);

  return (
    <StaffMessagesApp
      title="Store Messages"
      subtitle="Communicate with your store team and HQ"
      skeletonName="tier3-messages"
      headerExtra={
        userLocation ? (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: "0.72rem",
              color: "#667781",
              background: "#F0F2F5",
              padding: "4px 8px",
              borderRadius: 8,
            }}
          >
            <FiMapPin size={12} />
            {userLocation}
          </span>
        ) : null
      }
    />
  );
}
