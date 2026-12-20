import { Link, Route, Routes } from 'react-router';
import { AuthPage } from './auth/AuthPage.jsx';
import { Layout } from './components/Layout.jsx';
import { EditItemPage, NewItemPage } from './items/ItemFormPage.jsx';
import { ItemPage } from './items/ItemPage.jsx';
import { ItemsPage } from './items/ItemsPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage key="login" mode="login" />} />
      <Route path="/register" element={<AuthPage key="register" mode="register" />} />
      <Route element={<Layout />}>
        <Route index element={<ItemsPage />} />
        <Route path="/items/new" element={<NewItemPage />} />
        <Route path="/items/:id" element={<ItemPage />} />
        <Route path="/items/:id/edit" element={<EditItemPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

function NotFoundPage() {
  return (
    <>
      <h1>Page not found</h1>
      <Link to="/">Back to renewals</Link>
    </>
  );
}
