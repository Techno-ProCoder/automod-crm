import React from 'react';
import Tier0Sidebar from './Tier0Sidebar';
import LiveRefreshBroadcaster from './LiveRefreshBroadcaster';
import '../../pages/tier0/tier0.css';

const Tier0Layout = ({ children }) => {
  return (
    <div className="tier0-layout">
      <LiveRefreshBroadcaster />
      <Tier0Sidebar />
      <div className="tier0-layout-content">
        {children}
      </div>
    </div>
  );
};

export default Tier0Layout;
