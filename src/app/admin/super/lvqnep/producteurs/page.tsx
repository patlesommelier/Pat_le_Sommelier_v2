// Ancienne page « Producteurs » de LVQNEP : tout est maintenant dans la cave (section « Producteurs et base de Pat »).
import { redirect } from 'next/navigation';

export default function ProducteursLvqnep() {
  redirect('/admin/super/lvqnep#base');
}
