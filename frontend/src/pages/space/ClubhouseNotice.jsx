export function ClubhouseNotice({ as: Element = "div", className, tone = "status", icon: Icon, message, detail, children, ...props }) {
  return <Element className={className ? "clubhouse-notice " + className : "clubhouse-notice"}
    data-tone={tone} role={tone === "error" ? "alert" : "status"} {...props}>
    {Icon && <Icon aria-hidden="true" />}
    {message && <span>{message}{detail && <small>{detail}</small>}</span>}
    {children}
  </Element>;
}
