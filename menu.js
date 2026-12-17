// 左のメニュー。route は '#/<route>' の画面名。badge は件数（0 のときは出さない）。
window.YMENU = (() => {
  const count = {
    plannedToday: () => YD.state.vehicles.filter((v) => v.status === 'planned' && v.plannedDate <= YU.TODAY).length,
    outToday: () => YD.state.vehicles.filter((v) => v.status === 'in' && v.outPlannedDate && v.outPlannedDate <= YU.TODAY).length,
    lateWorks: () => YD.state.works.filter((w) => w.status === 'todo' && w.dueDate && w.dueDate < YU.TODAY && !YD.attached(w)).length,
    recheckSoon: () => YD.recheckList().filter((x) => x.info.daysLeft <= 7).length,
    unbilledCustomers: () => new Set(YD.unbilled().map((w) => (YD.vehicle(w.vehicleId) || {}).customerId)).size,
    overdueInvoices: () => YD.state.invoices.filter((inv) => YD.invoiceStatus(inv).overdue).length,
  };

  const groups = [
    { label: '', items: [{ route: 'home', label: 'ホーム', icon: 'home' }] },
    {
      label: '車両',
      items: [
        { route: 'vehicles', label: '車両をさがす', icon: 'search' },
        { route: 'intake', label: '搬入・入荷予定', icon: 'truckIn', badge: count.plannedToday, tone: 'blue' },
        { route: 'shipout', label: '搬出', icon: 'shipOut', badge: count.outToday, tone: 'blue' },
        { route: 'yard', label: '置き場所の配置', icon: 'map' },
      ],
    },
    {
      label: '作業',
      items: [
        { route: 'works', label: '作業の指示と完了', icon: 'wrench', badge: count.lateWorks, tone: 'amber' },
        { route: 'inspect', label: '検査と再検査の期限', icon: 'clock', badge: count.recheckSoon, tone: 'red' },
        { route: 'tablet', label: '現場の画面', icon: 'tablet' },
      ],
    },
    {
      label: 'お金',
      items: [
        { route: 'billing', label: '請求書をつくる', icon: 'bill', badge: count.unbilledCustomers, tone: 'blue' },
        { route: 'invoices', label: '請求書の一覧', icon: 'list' },
        { route: 'payments', label: '入金の消し込み', icon: 'yen', badge: count.overdueInvoices, tone: 'red' },
        { route: 'export', label: '本社へ渡すデータ', icon: 'export' },
      ],
    },
    { label: '設定', items: [{ route: 'masters', label: '料金表・マスタ', icon: 'gear' }] },
  ];

  // 詳細画面は、どのメニューの中にいるかを決めておく（左メニューの色を付けるため）
  const parentOf = { vehicle: 'vehicles', invoice: 'invoices' };

  return { groups, count, parentOf };
})();
