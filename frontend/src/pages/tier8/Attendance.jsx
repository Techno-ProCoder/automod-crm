import SelfServiceAttendancePage from "../../components/attendance/SelfServiceAttendancePage";

export default function Tier8Attendance() {
  return (
    <SelfServiceAttendancePage
      tierPath="tier8"
      skeletonName="tier8-attendance"
      skeletonLayout="tier5-attendance"
      subtitleHint="Check in to start your driver shift. Use Leaves & Absentees to mark time off."
    />
  );
}
