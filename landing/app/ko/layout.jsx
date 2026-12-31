import SiteLayout from "../SiteLayout";
import { metadataFor } from "../site";
export const metadata = metadataFor("ko");
export default function Layout({ children }) {
  return <SiteLayout lang="ko">{children}</SiteLayout>;
}
