import { Pagination } from '@heroui/react/pagination';
import { Table } from '@heroui/react/table';
import styles from './staff-table.module.css';

export function StaffTableFooter({ ariaLabel, label, total, page, pageSize, start = (page - 1) * pageSize, onPageChange }: {
  ariaLabel: string;
  label: string;
  total: number;
  page: number;
  pageSize: number;
  start?: number;
  onPageChange(page: number): void;
}) {
  return (
    <Table.Footer className={styles.footer}>
      <p className={styles.secondary} role="status">
        {total ? `${start + 1}\u2013${Math.min(start + pageSize, total)} of ${total}` : '0'} {label}{total === 1 ? '' : 's'}
      </p>
      <Pagination size="sm" className={styles.pagination} aria-label={ariaLabel}>
        <Pagination.Content>
          <Pagination.Item>
            <Pagination.Previous aria-label="Previous page" isDisabled={page === 1} onPress={() => onPageChange(page - 1)}>
              <Pagination.PreviousIcon />
            </Pagination.Previous>
          </Pagination.Item>
          <Pagination.Item>
            <Pagination.Next aria-label="Next page" isDisabled={start + pageSize >= total} onPress={() => onPageChange(page + 1)}>
              <Pagination.NextIcon />
            </Pagination.Next>
          </Pagination.Item>
        </Pagination.Content>
      </Pagination>
    </Table.Footer>
  );
}
