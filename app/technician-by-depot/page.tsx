import SidebarLayout from "@/components/common/SidebarLayout";
import TechnicianByDepot from "@/components/tables/TechnicianByDepot";

export default function TechnicianByDepotPage() {
  const navigation = (
    <div className="navtabs" role="tablist" aria-label="หน้าหลัก">
      <button
        type="button"
        role="tab"
        id="depot-viewer-tab"
        className="navtab-item navtab-active"
        aria-selected={true}
        aria-controls="depot-viewer-panel"
      >
        Technician by depot
      </button>
    </div>
  );

  return (
    <SidebarLayout navigation={navigation} themeToggle>
      <section id="depot-viewer-panel" role="tabpanel" aria-labelledby="depot-viewer-tab">
        <TechnicianByDepot directPhotos />
      </section>
    </SidebarLayout>
  );
}
