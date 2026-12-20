import { Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import { AnimatePresence } from "framer-motion";

import Header from "../components/Header";
import Footer from "../components/Footer";
import PageTransition from "../components/ui/PageTransition";
import { spacing } from "../colors";

const Layout = () => {
  const location = useLocation();

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: "100vh",
        pb: { xs: "calc(70px + env(safe-area-inset-bottom))", md: 0 },
      }}
    >
      <ScrollRestoration />
      <Header />
      <Box
        component="main"
        sx={{
          width: "100%",
          px: spacing.page,
          py: spacing.sectionCompact,
          flexGrow: 1,
          bgcolor: "#f6f7f9",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <Container
          maxWidth="xl"
          sx={{
            px: { xs: 0, sm: 1, md: 2 },
            maxWidth: { xs: "100%", sm: "100%", md: "1200px" },
          }}
        >
          <AnimatePresence mode="wait">
            <PageTransition key={location.pathname}>
              <Outlet />
            </PageTransition>
          </AnimatePresence>
        </Container>
      </Box>
      <Footer />
    </Box>
  );
};

export default Layout;
