import React from "react";
import CrmSkeleton from "./shared/CrmSkeleton";

/**
 * Full-viewport bootstrap loading (auth check). Uses Boneyard skeleton when configured.
 */
export default function AppLoadingScreen() {
  return (
    <CrmSkeleton name="app-bootstrap" loading layout="app-bootstrap">
      <div style={{ minHeight: "100vh", width: "100%", background: "#FFFFFF" }} />
    </CrmSkeleton>
  );
}
